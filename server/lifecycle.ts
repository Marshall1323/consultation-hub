import { db } from './db';
import { notifyBooking } from './events';
import { lockLawyer } from './schedule';

export async function settleDue() {
  const now = new Date();
  const [bookings, moves, repeats] = await Promise.all([
    db.booking.findMany({ where: { OR: [{ status: 'PENDING', expiresAt: { lte: now } }, { status: 'CONFIRMED', endAt: { lte: now } }] },
      select: { offer: { select: { lawyerId: true } } } }),
    db.rescheduleRequest.findMany({ where: { status: 'PENDING', expiresAt: { lte: now } }, select: { booking: { select: { offer: { select: { lawyerId: true } } } } } }),
    db.repeatConsultationRequest.findMany({ where: { status: 'PENDING', expiresAt: { lte: now } }, select: { booking: { select: { offer: { select: { lawyerId: true } } } } } }),
  ]);
  const lawyers = new Set([
    ...bookings.map(row => row.offer.lawyerId),
    ...moves.map(row => row.booking.offer.lawyerId),
    ...repeats.map(row => row.booking.offer.lawyerId),
  ]);
  for (const lawyerId of lawyers) {
    await db.$transaction(async tx => {
      await lockLawyer(tx, lawyerId);
      const offer = { lawyerId };
      const where = { booking: { offer }, status: 'PENDING' as const, expiresAt: { lte: now } };
      const expired = await tx.booking.updateManyAndReturn({ where: { offer, status: 'PENDING', expiresAt: { lte: now } }, data: { status: 'EXPIRED' }, select: { id: true } });
      const completed = await tx.booking.updateManyAndReturn({ where: { offer, status: 'CONFIRMED', endAt: { lte: now } }, data: { status: 'COMPLETED' }, select: { id: true } });
      const expiredMoves = await tx.rescheduleRequest.updateManyAndReturn({ where, data: { status: 'EXPIRED' }, select: { bookingId: true } });
      const expiredRepeats = await tx.repeatConsultationRequest.updateManyAndReturn({ where, data: { status: 'EXPIRED' }, select: { bookingId: true } });
      for (const { id } of expired) await notifyBooking(tx, 'BOOKING_EXPIRED', id);
      for (const { id } of completed) await notifyBooking(tx, 'BOOKING_COMPLETED', id);
      for (const row of expiredMoves) await notifyBooking(tx, 'RESCHEDULE_EXPIRED', row.bookingId);
      for (const row of expiredRepeats) await notifyBooking(tx, 'REPEAT_EXPIRED', row.bookingId);
    });
  }
}

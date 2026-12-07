import type { Prisma } from './generated/client';

export async function notify(tx: Prisma.TransactionClient, kind: string, recipients: number[], bookingId?: number) {
  await tx.notification.createMany({
    data: [...new Set(recipients)].map(userId => ({ userId, kind, bookingId })),
  });
}

export async function notifyBooking(tx: Prisma.TransactionClient, kind: string, id: number) {
  const booking = await tx.booking.findUniqueOrThrow({
    where: { id }, select: { clientId: true, offer: { select: { lawyer: { select: { userId: true } } } } },
  });
  await notify(tx, kind, [booking.clientId, booking.offer.lawyer.userId], id);
}

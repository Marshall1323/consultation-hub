import 'reflect-metadata';
import {
  BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Headers,
  HttpCode, Module, NotFoundException, Param, ParseIntPipe, Post, Query, Req, Res, UnauthorizedException,
} from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DateTime } from 'luxon';
import { db } from './db';
import { dateForSlots, expiresAt, leadTime, slots, zone } from './slots';
import { matchesPassword, newToken, passwordHash, tokenHash } from './auth';
import { addException, deleteScheduleEntry, getSchedule, lockLawyer, saveHours } from './schedule';
import type { Prisma } from './generated/client';
import { requireUser, sessionToken, user } from './access';
import { DirectoryController } from './directory';
import { AccountSettingsController } from './account-settings';
import { AvatarController } from './avatar';
import { notifyBooking } from './events';
import { settleDue } from './lifecycle';
import { publicDirectoryResponse } from './public-directory-cache';
import type { DirectoryRequest, DirectoryResponse } from './public-directory-cache';

const cookieName = 'consultslot_session';
const lifetime = 8 * 3600;
type CookieResponse = { setHeader(name: string, value: string): void };
const cookie = (value: string, seconds: number) =>
  `${cookieName}=${value}; Path=/api; HttpOnly; SameSite=Strict; Max-Age=${seconds}${process.env.VERCEL ? '; Secure' : ''}`;
const activeOffers = { active: true, lawyer: { user: { blocked: false } }, service: { category: { active: true } } };
const publicLawyers = { user: { blocked: false }, offers: { some: activeOffers } };
const homePageSize = 6;
const profileFields = {
  id: true, area: true, areaEn: true, qualification: true, qualificationEn: true, years: true,
  description: true, descriptionEn: true, user: { select: { name: true, avatarUrl: true } },
  specialization: true, specializationEn: true, category: true, consultationLanguages: true,
  offers: { where: activeOffers, include: { service: { include: { category: true } } }, orderBy: { id: 'asc' as const } },
};
const withBooking = {
  include: {
    client: { select: { name: true } },
    offer: { include: { lawyer: { select: { user: { select: { name: true } } } } } },
    reschedules: { take: 1, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] },
    repeatRequests: { take: 1, orderBy: { id: 'desc' }, omit: { meeting: true } },
  },
} satisfies { include: Prisma.BookingInclude };

const requireLawyer = (raw?: string) => requireUser(raw, 'LAWYER');

function meetingDetails(format: string, value: unknown) {
  const meeting = typeof value === 'string' ? value.trim() : '';
  if (!meeting || meeting.length > 500 || (format === 'online' &&
      (!/^https:\/\/[^\s]+$/i.test(meeting) || !URL.canParse(meeting))))
    throw new BadRequestException('INVALID_MEETING');
  return meeting;
}

async function confirmationMeeting(tx: Prisma.TransactionClient, format: string, lawyerId: number, value: unknown) {
  if (format === 'offline') {
    const profile = await tx.lawyerProfile.findUniqueOrThrow({ where: { id: lawyerId }, select: { officeAddress: true } });
    return meetingDetails(format, profile.officeAddress ?? value);
  }
  return meetingDetails(format, value);
}

async function newSession(account: { id: number; email: string; passwordHash: string }, response: CookieResponse) {
  const token = newToken();
  await db.$transaction(async tx => {
    const valid = await tx.$queryRaw<{ id: number }[]>`
      SELECT id FROM "User"
      WHERE id = ${account.id} AND email = ${account.email} AND "passwordHash" = ${account.passwordHash} AND NOT blocked
      FOR UPDATE`;
    if (!valid.length) throw new UnauthorizedException('INVALID_CREDENTIALS');
    await tx.session.create({ data: { userId: account.id, tokenHash: tokenHash(token), expiresAt: new Date(Date.now() + lifetime * 1000) } });
  });
  response.setHeader('Set-Cookie', cookie(token, lifetime));
}

async function occupiedIntervals(
  tx: Prisma.TransactionClient, participants: Prisma.BookingWhereInput, start: Date, end: Date, now: number,
) {
  const dateFilter = {
    startAt: { lt: end },
    endAt: { gt: start },
  };
  const activeReserve = { status: 'PENDING', expiresAt: { gt: new Date(now) } } as const;
  const [busy, proposals, repeats] = await Promise.all([
    tx.booking.findMany({ where: {
      AND: [participants, { OR: [{ status: 'CONFIRMED' }, activeReserve] }],
      ...dateFilter,
    }, select: { startAt: true, endAt: true } }),
    tx.rescheduleRequest.findMany({ where: {
      booking: { ...participants, status: 'CONFIRMED' }, ...activeReserve, ...dateFilter,
    }, select: { startAt: true, endAt: true } }),
    tx.repeatConsultationRequest.findMany({ where: {
      booking: participants, ...activeReserve, ...dateFilter,
    }, select: { startAt: true, endAt: true } }),
  ]);
  return [...busy, ...proposals, ...repeats].flatMap(b => b.startAt && b.endAt ? [{ start: +b.startAt, end: +b.endAt }] : []);
}

async function lockClientCalendar(tx: Prisma.TransactionClient, clientId: number) {
  // Acquire this lock after the existing lawyer lock. It serializes reservations across different lawyers.
  await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${clientId} FOR NO KEY UPDATE`;
}

async function nextAvailableDay(offerId: number, after: string, now: number, duration?: number) {
  const day = dateForSlots(after, now);
  if (!day) throw new BadRequestException('INVALID_DATE');
  const offer = await db.lawyerService.findFirst({ where: { id: offerId, ...(duration === undefined ? activeOffers : {}) } });
  if (!offer) throw new NotFoundException('OFFER_NOT_FOUND');
  const start = day.plus({ days: 1 });
  const end = DateTime.fromMillis(now, { zone }).startOf('day').plus({ days: 31 });
  if (start >= end) return { date: null };
  const [hours, exceptions, blocked] = await Promise.all([
    db.workSchedule.findMany({ where: { lawyerId: offer.lawyerId }, include: { breaks: true } }),
    db.scheduleException.findMany({ where: { lawyerId: offer.lawyerId, date: {
      gte: new Date(start.toISODate()!), lt: new Date(end.toISODate()!),
    } } }),
    occupiedIntervals(db, { offer: { lawyerId: offer.lawyerId } }, start.toJSDate(), end.toJSDate(), now),
  ]);
  for (let cursor = start; cursor < end; cursor = cursor.plus({ days: 1 })) {
    const date = cursor.toISODate()!;
    const available = slots(cursor, hours.filter(h => h.weekday === cursor.weekday), duration ?? offer.duration,
      blocked, now, exceptions.filter(e => e.date.toISOString().slice(0, 10) === date));
    if (available.length) return { date };
  }
  return { date: null };
}

async function availability(tx: Prisma.TransactionClient, offerId: number, date: string, now: number, bookedDuration?: number) {
  const day = dateForSlots(date, now);
  if (!day) throw new BadRequestException('INVALID_DATE');
  const offer = await tx.lawyerService.findFirst({ where: { id: offerId, ...(bookedDuration === undefined ? activeOffers : {}) } });
  if (!offer) throw new NotFoundException('OFFER_NOT_FOUND');
  const [hours, exceptions, blocked] = await Promise.all([
    tx.workSchedule.findMany({ where: { lawyerId: offer.lawyerId, weekday: day.weekday }, include: { breaks: true } }),
    tx.scheduleException.findMany({ where: { lawyerId: offer.lawyerId, date: new Date(date + 'T00:00:00Z') } }),
    occupiedIntervals(tx, { offer: { lawyerId: offer.lawyerId } }, day.toJSDate(), day.plus({ days: 1 }).toJSDate(), now),
  ]);
  return { offer, times: slots(day, hours, bookedDuration ?? offer.duration, blocked, now, exceptions) };
}

type Actor = Awaited<ReturnType<typeof requireUser>>;
function bookingProvider(userId: number): Prisma.BookingWhereInput {
  return { offer: { lawyer: { userId } } };
}

function bookingOwner(actor: Actor): Prisma.BookingWhereInput {
  if (actor.role === 'ADMIN') throw new ForbiddenException('PARTICIPANT_ONLY');
  const client = { clientId: actor.id };
  return actor.role === 'LAWYER' ? { OR: [client, bookingProvider(actor.id)] } : client;
}

async function ownedBooking(tx: Prisma.TransactionClient, id: number, actor: Actor, scope: 'participant' | 'provider' = 'participant') {
  const owner = scope === 'provider' ? bookingProvider(actor.id) : bookingOwner(actor);
  const record = await tx.booking.findFirst({
    where: { id, ...owner }, include: { offer: { select: { lawyerId: true } } },
  });
  if (!record) throw new NotFoundException('BOOKING_NOT_FOUND');
  return record;
}

@Controller()
class CatalogController {
  @Get('home')
  home(@Req() request: DirectoryRequest, @Res({ passthrough: true }) response: DirectoryResponse, @Query('page') rawPage?: string) {
    const requestedPage = Number(rawPage ?? 1);
    if (!Number.isSafeInteger(requestedPage) || requestedPage < 1) throw new BadRequestException('INVALID_PAGE');
    return publicDirectoryResponse(`home:${requestedPage}`, async () => {
      const [total, categories, services] = await Promise.all([
        db.lawyerProfile.count({ where: publicLawyers }),
        db.legalCategory.findMany({ where: { active: true }, orderBy: { name: 'asc' } }),
        db.lawyerService.findMany({ where: activeOffers, distinct: ['name'], orderBy: { id: 'asc' }, select: { name: true, nameEn: true } }),
      ]);
      const page = Math.min(requestedPage, Math.max(1, Math.ceil(total / homePageSize)));
      const lawyers = await db.lawyerProfile.findMany({
        where: publicLawyers, orderBy: { id: 'asc' }, skip: (page - 1) * homePageSize, take: homePageSize,
        select: {
          id: true, user: { select: { name: true, avatarUrl: true } }, specialization: true, specializationEn: true, years: true,
          offers: { where: activeOffers, select: { name: true, nameEn: true, price: true, format: true } },
        },
      });
      return { page, pageSize: homePageSize, total, lawyers, categories, services };
    }, request, response);
  }

  @Get('lawyers')
  lawyers(@Req() request: DirectoryRequest, @Res({ passthrough: true }) response: DirectoryResponse) {
    return publicDirectoryResponse('lawyers', () => db.lawyerProfile.findMany({
      where: publicLawyers,
      select: profileFields, orderBy: { id: 'asc' },
    }), request, response);
  }

  @Get('lawyers/:id')
  async lawyer(@Param('id', ParseIntPipe) id: number) {
    const lawyer = await db.lawyerProfile.findFirst({ where: { id, ...publicLawyers }, select: profileFields });
    if (!lawyer) throw new NotFoundException('LAWYER_UNAVAILABLE');
    return lawyer;
  }

}

@Controller()
class AuthController {
  @Get('me')
  me(@Headers('cookie') raw?: string) { return user(raw); }

  @Post('auth')
  @HttpCode(200)
  async authenticate(@Body() body: Record<string, unknown>, @Res({ passthrough: true }) response: CookieResponse) {
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body?.password === 'string' ? body.password : '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || password.length < 8 || password.length > 128)
      throw new BadRequestException('INVALID_CREDENTIALS');
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    let account;
    if (body.register === true) {
      if (name.length < 2 || name.length > 100) throw new BadRequestException('INVALID_NAME');
      try {
        account = await db.user.create({ data: { email, name, passwordHash: passwordHash(password) } });
      } catch (error) {
        if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002') throw new ConflictException('EMAIL_EXISTS');
        throw error;
      }
    } else {
      account = await db.user.findUnique({ where: { email } });
      if (!account || account.blocked || !matchesPassword(password, account.passwordHash)) throw new UnauthorizedException('INVALID_CREDENTIALS');
    }
    await newSession(account, response);
    return { id: account.id, name: account.name, role: account.role, avatarUrl: account.avatarUrl };
  }

  @Post('logout')
  @HttpCode(204)
  async logout(@Headers('cookie') raw: string, @Res({ passthrough: true }) response: CookieResponse) {
    const token = sessionToken(raw);
    if (token) await db.session.deleteMany({ where: { tokenHash: tokenHash(token) } });
    response.setHeader('Set-Cookie', cookie('', 0));
  }

}

@Controller()
class ScheduleController {
  @Get('offers/:id/slots')
  async times(@Param('id', ParseIntPipe) id: number, @Query('date') date: string, @Query('next') next: string, @Headers('cookie') raw?: string) {
    const actor = await requireUser(raw);
    if (actor.role !== 'CLIENT') throw new ForbiddenException('CLIENT_ONLY');
    if (next === '1') return nextAvailableDay(id, date, Date.now());
    return (await availability(db, id, date, Date.now())).times;
  }

  @Get('schedule')
  async schedule(@Headers('cookie') raw?: string) {
    return getSchedule((await requireLawyer(raw)).id);
  }

  @Post('schedule/hours')
  async setHours(@Body() body: Record<string, unknown>, @Headers('cookie') raw?: string) {
    const actor = await requireLawyer(raw);
    return saveHours(actor.id, body);
  }

  @Post('schedule/exceptions')
  async createException(@Body() body: Record<string, unknown>, @Headers('cookie') raw?: string) {
    const actor = await requireLawyer(raw);
    return addException(actor.id, body);
  }

  @Post('schedule/:collection/:id/remove')
  @HttpCode(204)
  async removeEntry(@Param('collection') collection: string, @Param('id', ParseIntPipe) id: number, @Headers('cookie') raw?: string) {
    const actor = await requireLawyer(raw);
    if (collection !== 'hours' && collection !== 'exceptions') throw new NotFoundException('SCHEDULE_NOT_FOUND');
    await deleteScheduleEntry(actor.id, id, collection === 'exceptions');
  }

}

// Called under the lawyer lock when a request arrives before the scheduled cleanup.
async function expirePendingMove(tx: Prisma.TransactionClient, bookingId: number, now: Date) {
  const expired = await tx.rescheduleRequest.updateMany({
    where: { bookingId, status: 'PENDING', expiresAt: { lte: now } },
    data: { status: 'EXPIRED' },
  });
  if (expired.count) await notifyBooking(tx, 'RESCHEDULE_EXPIRED', bookingId);
}

@Controller()
class BookingController {
  @Post('bookings')
  async book(@Body() body: Record<string, unknown>, @Headers('cookie') raw?: string) {
    const actor = await requireUser(raw);
    if (actor.role !== 'CLIENT') throw new ForbiddenException('CLIENT_ONLY');
    const offerId = Number(body?.offerId);
    const startAt = typeof body?.startAt === 'string' ? DateTime.fromISO(body.startAt, { setZone: true }) : null;
    if (!Number.isSafeInteger(offerId) || !startAt?.isValid) throw new BadRequestException('INVALID_BOOKING');
    return db.$transaction(async tx => {
      const offer = await tx.lawyerService.findFirst({ where: { id: offerId, ...activeOffers } });
      if (!offer) throw new NotFoundException('OFFER_NOT_FOUND');
      await lockLawyer(tx, offer.lawyerId);
      await lockClientCalendar(tx, actor.id);
      const now = Date.now();
      const { offer: current, times } = await availability(tx, offerId, startAt.setZone(zone).toISODate()!, now);
      const start = startAt.toJSDate();
      const end = startAt.plus({ minutes: current.duration }).toJSDate();
      if (!times.includes(start.toISOString())) throw new ConflictException('SLOT_TAKEN');
      if (body.acceptClientOverlap !== true) {
        const conflicts = await occupiedIntervals(tx, { clientId: actor.id }, start, end, now);
        if (conflicts.length) throw new ConflictException('CLIENT_TIME_OVERLAP');
      }
      const created = await tx.booking.create({ data: {
        clientId: actor.id, offerId, startAt: start, endAt: end,
        expiresAt: expiresAt(startAt.toMillis(), now), price: current.price, format: current.format,
      }, ...withBooking });
      await notifyBooking(tx, 'BOOKING_REQUESTED', created.id);
      return created;
    });
  }

  @Get('bookings')
  async list(@Headers('cookie') raw?: string) {
    const actor = await requireUser(raw);
    await settleDue();
    const [rows, profile] = await Promise.all([
      db.booking.findMany({ where: bookingOwner(actor), orderBy: { startAt: 'asc' }, ...withBooking }),
      actor.role === 'LAWYER' ? db.lawyerProfile.findUnique({ where: { userId: actor.id }, select: { officeAddress: true } }) : null,
    ]);
    const now = Date.now();
    return rows.map(row => ({ ...row,
      officeAddress: row.format === 'offline' && row.clientId !== actor.id ? profile?.officeAddress : undefined,
      reschedules: row.reschedules.map(proposal => ({
      ...proposal, status: proposal.status === 'PENDING' && +proposal.expiresAt <= now ? 'EXPIRED' : proposal.status,
    })), status: row.status === 'PENDING' && +row.expiresAt <= now ? 'EXPIRED'
      : row.status === 'CONFIRMED' && +row.endAt <= now ? 'COMPLETED' : row.status }));
  }

  @Post('bookings/:id/decision')
  @HttpCode(200)
  async decide(@Param('id', ParseIntPipe) id: number, @Body() body: Record<string, unknown>, @Headers('cookie') raw?: string) {
    const actor = await requireLawyer(raw);
    if (body?.decision !== 'CONFIRMED' && body?.decision !== 'REJECTED') throw new BadRequestException('INVALID_DECISION');
    const decision = body.decision;
    return db.$transaction(async tx => {
      const record = await tx.booking.findFirst({
        where: { id, ...bookingProvider(actor.id) }, include: { offer: true },
      });
      if (!record) throw new NotFoundException('BOOKING_NOT_FOUND');
      await lockLawyer(tx, record.offer.lawyerId);
      const updated = await tx.booking.updateMany({
        where: { id, status: 'PENDING', expiresAt: { gt: new Date() } },
        data: { status: decision, meeting: null },
      });
      if (!updated.count) throw new ConflictException('ALREADY_DECIDED');
      if (decision === 'REJECTED') await notifyBooking(tx, 'BOOKING_REJECTED', id);
      return tx.booking.findUnique({ where: { id }, ...withBooking });
    });
  }

  @Post('bookings/:id/cancel')
  @HttpCode(204)
  async cancel(@Param('id', ParseIntPipe) id: number, @Headers('cookie') raw?: string) {
    const actor = await requireUser(raw);
    await db.$transaction(async tx => {
      const record = await ownedBooking(tx, id, actor);
      await lockLawyer(tx, record.offer.lawyerId);
      const updated = await tx.booking.updateMany({
        where: { id, status: 'CONFIRMED', startAt: { gte: new Date(Date.now() + leadTime) } },
        data: { status: 'CANCELLED', meeting: null },
      });
      if (!updated.count) throw new ConflictException('CANNOT_CANCEL');
      await expirePendingMove(tx, id, new Date());
      await tx.rescheduleRequest.updateMany({ where: { bookingId: id, status: 'PENDING' }, data: { status: 'CANCELLED' } });
      await notifyBooking(tx, 'BOOKING_CANCELLED', id);
    });
  }

  @Get('bookings/:id/reschedule-slots')
  async rescheduleSlots(@Param('id', ParseIntPipe) id: number, @Query('date') date: string, @Query('next') next: string, @Headers('cookie') raw?: string) {
    const record = await ownedBooking(db, id, await requireUser(raw));
    const now = Date.now();
    if (record.status !== 'CONFIRMED' || +record.startAt < now + leadTime) throw new ConflictException('CANNOT_RESCHEDULE');
    if (next === '1') return nextAvailableDay(record.offerId, date, now, (+record.endAt - +record.startAt) / 60000);
    return (await availability(db, record.offerId, date, now, (+record.endAt - +record.startAt) / 60000)).times;
  }

  @Post('bookings/:id/reschedule')
  async propose(@Param('id', ParseIntPipe) id: number, @Body() body: Record<string, unknown>, @Headers('cookie') raw?: string) {
    const actor = await requireUser(raw);
    const startAt = typeof body?.startAt === 'string' ? DateTime.fromISO(body.startAt, { setZone: true }) : null;
    if (!startAt?.isValid) throw new BadRequestException('INVALID_BOOKING');
    return db.$transaction(async tx => {
      const original = await ownedBooking(tx, id, actor);
      await lockLawyer(tx, original.offer.lawyerId);
      const record = await ownedBooking(tx, id, actor);
      const now = Date.now();
      if (record.status !== 'CONFIRMED' || +record.startAt < now + leadTime) throw new ConflictException('CANNOT_RESCHEDULE');
      await expirePendingMove(tx, id, new Date(now));
      if (await tx.rescheduleRequest.findFirst({ where: { bookingId: id, status: 'PENDING' } }))
        throw new ConflictException('PROPOSAL_EXISTS');
      const duration = (+record.endAt - +record.startAt) / 60000;
      const { times } = await availability(tx, record.offerId, startAt.setZone(zone).toISODate()!, now, duration);
      if (!times.includes(startAt.toJSDate().toISOString())) throw new ConflictException('SLOT_TAKEN');
      const proposal = await tx.rescheduleRequest.create({ data: {
        bookingId: id, initiatorId: actor.id, startAt: startAt.toJSDate(), endAt: startAt.plus({ minutes: duration }).toJSDate(),
        fromStartAt: record.startAt,
        expiresAt: new Date(Math.min(now + 86400000, +record.startAt, startAt.toMillis())),
      } });
      await notifyBooking(tx, 'RESCHEDULE_REQUESTED', id);
      return proposal;
    });
  }

  @Post('bookings/:id/reschedule/:proposalId/decision')
  @HttpCode(204)
  async decideReschedule(@Param('id', ParseIntPipe) id: number, @Param('proposalId', ParseIntPipe) proposalId: number,
    @Body() body: Record<string, unknown>, @Headers('cookie') raw?: string) {
    const actor = await requireUser(raw);
    const decision = body?.decision;
    if (decision !== 'ACCEPTED' && decision !== 'REJECTED') throw new BadRequestException('INVALID_DECISION');
    await db.$transaction(async tx => {
      const record = await ownedBooking(tx, id, actor);
      await lockLawyer(tx, record.offer.lawyerId);
      const proposal = await tx.rescheduleRequest.findFirst({ where: { id: proposalId, bookingId: id } });
      if (!proposal) throw new NotFoundException('BOOKING_NOT_FOUND');
      if (proposal.initiatorId === actor.id) throw new ForbiddenException('OTHER_PARTICIPANT_ONLY');
      const current = await tx.booking.findUniqueOrThrow({ where: { id } });
      if (current.status !== 'CONFIRMED' || proposal.status !== 'PENDING' || +proposal.expiresAt <= Date.now())
        throw new ConflictException('ALREADY_DECIDED');
      if (decision === 'ACCEPTED') await tx.booking.update({
        where: { id }, data: { startAt: proposal.startAt, endAt: proposal.endAt },
      });
      await tx.rescheduleRequest.update({ where: { id: proposalId }, data: { status: decision } });
      await notifyBooking(tx, 'RESCHEDULE_' + decision, id);
    });
  }

}

@Controller()
class NotificationController {
  @Get('notifications')
  async notifications(@Headers('cookie') raw?: string) {
    const actor = await requireUser(raw);
    await settleDue();
    return db.notification.findMany({ where: { userId: actor.id }, orderBy: { id: 'desc' } });
  }

  @Post('notifications/:id/read')
  @HttpCode(204)
  async readNotice(@Param('id', ParseIntPipe) id: number, @Headers('cookie') raw?: string) {
    const actor = await requireUser(raw);
    await db.notification.updateMany({ where: { id, userId: actor.id, readAt: null }, data: { readAt: new Date() } });
  }

}

@Controller()
class MeetingController {
  @Post('bookings/:id/meeting')
  @HttpCode(204)
  async saveMeeting(@Param('id', ParseIntPipe) id: number, @Body() body: Record<string, unknown>, @Headers('cookie') raw?: string) {
    const actor = await requireLawyer(raw);
    await db.$transaction(async tx => {
      const record = await ownedBooking(tx, id, actor, 'provider');
      await lockLawyer(tx, record.offer.lawyerId);
      const current = await tx.booking.findUniqueOrThrow({ where: { id } });
      const meeting = meetingDetails(record.format, body?.meeting);
      const updated = await tx.booking.updateMany({
        where: { id, status: 'CONFIRMED', endAt: { gt: new Date() } }, data: { meeting },
      });
      if (!updated.count) throw new ConflictException('ALREADY_DECIDED');
      await notifyBooking(tx, current.meeting ? 'MEETING_UPDATED' : 'BOOKING_CONFIRMED', id);
    });
  }

}

@Controller()
class RepeatController {
  @Post('bookings/:id/repeat')
  async startRepeat(@Param('id', ParseIntPipe) id: number, @Body() body: Record<string, unknown>, @Headers('cookie') raw?: string) {
    const actor = await requireUser(raw);
    await settleDue();
    return db.$transaction(async tx => {
      const record = await ownedBooking(tx, id, actor);
      await lockLawyer(tx, record.offer.lawyerId);
      if (record.status !== 'COMPLETED') throw new ConflictException('REPEAT_REQUIRES_COMPLETED');
      if (await tx.repeatConsultationRequest.findFirst({ where: { bookingId: id, status: { in: ['NEEDS_DURATION', 'NEEDS_SLOT', 'PENDING'] } } }))
        throw new ConflictException('PROPOSAL_EXISTS');
      const lawyerStarts = record.clientId !== actor.id;
      const meeting = lawyerStarts ? await confirmationMeeting(tx, record.format, record.offer.lawyerId, body?.meeting) : null;
      const proposal = await tx.repeatConsultationRequest.create({ data: {
        bookingId: id, initiatorId: actor.id, status: lawyerStarts ? 'NEEDS_SLOT' : 'NEEDS_DURATION',
        duration: lawyerStarts ? repeatDuration(body?.duration) : null, meeting,
      } });
      if (!lawyerStarts) await notifyBooking(tx, 'REPEAT_REQUESTED', id);
      return proposal;
    });
  }

  @Post('bookings/:id/repeat/:proposalId/duration')
  @HttpCode(204)
  async setRepeatDuration(@Param('id', ParseIntPipe) id: number, @Param('proposalId', ParseIntPipe) proposalId: number,
    @Body() body: Record<string, unknown>, @Headers('cookie') raw?: string) {
    const actor = await requireLawyer(raw);
    const duration = repeatDuration(body?.duration);
    await db.$transaction(async tx => {
      const record = await ownedBooking(tx, id, actor, 'provider');
      await lockLawyer(tx, record.offer.lawyerId);
      const updated = await tx.repeatConsultationRequest.updateMany({
        where: { id: proposalId, bookingId: id, status: 'NEEDS_DURATION' }, data: { duration, status: 'NEEDS_SLOT' },
      });
      if (!updated.count) throw new ConflictException('ALREADY_DECIDED');
      await notifyBooking(tx, 'REPEAT_DURATION', id);
    });
  }

  @Get('bookings/:id/repeat/:proposalId/slots')
  async repeatSlots(@Param('id', ParseIntPipe) id: number, @Param('proposalId', ParseIntPipe) proposalId: number,
    @Query('date') date: string, @Query('next') next: string, @Headers('cookie') raw?: string) {
    const actor = await requireUser(raw);
    const record = await ownedBooking(db, id, actor);
    const request = await repeatSlotRequest(db, id, proposalId, actor.id);
    if (next === '1') return nextAvailableDay(record.offerId, date, Date.now(), request.duration);
    return (await availability(db, record.offerId, date, Date.now(), request.duration)).times;
  }

  @Post('bookings/:id/repeat/:proposalId/slots')
  @HttpCode(204)
  async proposeRepeatTime(@Param('id', ParseIntPipe) id: number, @Param('proposalId', ParseIntPipe) proposalId: number,
    @Body() body: Record<string, unknown>, @Headers('cookie') raw?: string) {
    const actor = await requireUser(raw);
    const startAt = typeof body?.startAt === 'string' ? DateTime.fromISO(body.startAt, { setZone: true }) : null;
    if (!startAt?.isValid) throw new BadRequestException('INVALID_BOOKING');
    await db.$transaction(async tx => {
      const record = await ownedBooking(tx, id, actor);
      await lockLawyer(tx, record.offer.lawyerId);
      const request = await repeatSlotRequest(tx, id, proposalId, actor.id);
      const now = Date.now();
      const { times } = await availability(tx, record.offerId, startAt.setZone(zone).toISODate()!, now, request.duration);
      if (!times.includes(startAt.toJSDate().toISOString())) throw new ConflictException('SLOT_TAKEN');
      await tx.repeatConsultationRequest.update({ where: { id: proposalId }, data: {
        startAt: startAt.toJSDate(), endAt: startAt.plus({ minutes: request.duration }).toJSDate(),
        expiresAt: expiresAt(+startAt, now), status: 'PENDING',
      } });
      await notifyBooking(tx, 'REPEAT_TIME', id);
    });
  }

  @Post('bookings/:id/repeat/:proposalId/decision')
  @HttpCode(204)
  async decideRepeat(@Param('id', ParseIntPipe) id: number, @Param('proposalId', ParseIntPipe) proposalId: number,
    @Body() body: Record<string, unknown>, @Headers('cookie') raw?: string) {
    const actor = await requireUser(raw);
    const decision = body?.decision;
    if (decision !== 'ACCEPTED' && decision !== 'REJECTED') throw new BadRequestException('INVALID_DECISION');
    await db.$transaction(async tx => {
      const record = await ownedBooking(tx, id, actor);
      await lockLawyer(tx, record.offer.lawyerId);
      const request = await tx.repeatConsultationRequest.findFirst({ where: { id: proposalId, bookingId: id } });
      if (!request) throw new NotFoundException('BOOKING_NOT_FOUND');
      if (request.initiatorId === actor.id) throw new ForbiddenException('OTHER_PARTICIPANT_ONLY');
      if (request.status !== 'PENDING' || !request.startAt || !request.endAt || !request.expiresAt || +request.expiresAt <= Date.now())
        throw new ConflictException('ALREADY_DECIDED');
      if (decision === 'ACCEPTED') {
        const meeting = request.initiatorId === record.clientId
          ? await confirmationMeeting(tx, record.format, record.offer.lawyerId, body?.meeting)
          : request.meeting;
        const booking = await tx.booking.create({ data: {
          clientId: record.clientId, offerId: record.offerId, previousBookingId: id,
          startAt: request.startAt, endAt: request.endAt, expiresAt: request.expiresAt,
          status: 'CONFIRMED', price: record.price, format: record.format, meeting,
        } });
        await notifyBooking(tx, 'REPEAT_ACCEPTED', booking.id);
      } else await notifyBooking(tx, 'REPEAT_REJECTED', id);
      await tx.repeatConsultationRequest.update({ where: { id: proposalId }, data: { status: decision } });
    });
  }
}

function repeatDuration(value: unknown) {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 1440)
    throw new BadRequestException('INVALID_FIELDS');
  return value;
}

async function repeatSlotRequest(tx: Prisma.TransactionClient, bookingId: number, id: number, actorId: number) {
  const request = await tx.repeatConsultationRequest.findFirst({ where: { bookingId, id } });
  if (!request) throw new NotFoundException('BOOKING_NOT_FOUND');
  if (request.initiatorId !== actorId) throw new ForbiddenException('INITIATOR_ONLY');
  if (request.status !== 'NEEDS_SLOT' || request.duration === null) throw new ConflictException('ALREADY_DECIDED');
  return { duration: request.duration };
}


@Controller('internal')
class LifecycleController {
  @Get('settle')
  @HttpCode(204)
  async run(@Headers('authorization') authorization?: string) {
    const secret = process.env.CRON_SECRET;
    if (!secret || authorization !== 'Bearer ' + secret) throw new UnauthorizedException();
    await settleDue();
  }
}

@Module({ controllers: [CatalogController] })
class CatalogModule {}

@Module({ controllers: [AuthController] })
class AuthModule {}

@Module({ controllers: [ScheduleController] })
class ScheduleModule {}

@Module({ controllers: [BookingController] })
class BookingModule {}

@Module({ controllers: [NotificationController] })
class NotificationModule {}

@Module({ controllers: [MeetingController] })
class MeetingModule {}

@Module({ controllers: [RepeatController] })
class RepeatModule {}

@Module({ controllers: [LifecycleController] })
class LifecycleModule {}

@Module({ controllers: [DirectoryController] })
class DirectoryModule {}

@Module({ controllers: [AccountSettingsController] })
class AccountSettingsModule {}

@Module({ controllers: [AvatarController] })
class AvatarModule {}

@Module({ imports: [
  CatalogModule,
  AuthModule,
  ScheduleModule,
  BookingModule,
  NotificationModule,
  MeetingModule,
  RepeatModule,
  LifecycleModule,
  DirectoryModule,
  AccountSettingsModule,
  AvatarModule
] })
class AppModule {}

export async function createApp() {
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix('api');
  return app;
}

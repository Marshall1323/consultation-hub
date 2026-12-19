import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { DateTime } from 'luxon';
import { db } from './db';
import type { Prisma } from './generated/client';
import { overlaps } from './slots';

export function lockLawyer(tx: Prisma.TransactionClient, lawyerId: number) {
  return tx.$queryRaw`SELECT id FROM "LawyerProfile" WHERE id = ${lawyerId} FOR UPDATE`;
}

function integer(value: unknown, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max)
    throw new BadRequestException('INVALID_SCHEDULE');
  return value;
}

function interval(data: unknown) {
  if (!data || typeof data !== 'object' || !('startMinute' in data) || !('endMinute' in data))
    throw new BadRequestException('INVALID_SCHEDULE');
  const startMinute = integer(data.startMinute, 0, 1439);
  return { startMinute, endMinute: integer(data.endMinute, startMinute + 1, 1440) };
}

async function profileId(userId: number) {
  const profile = await db.lawyerProfile.findUnique({ where: { userId }, select: { id: true } });
  if (!profile) throw new NotFoundException('LAWYER_PROFILE_NOT_FOUND');
  return profile.id;
}

export async function getSchedule(userId: number) {
  const lawyerId = await profileId(userId);
  const [hours, exceptions] = await Promise.all([
    db.workSchedule.findMany({ where: { lawyerId }, include: { breaks: { orderBy: { startMinute: 'asc' } } }, orderBy: [{ weekday: 'asc' }, { startMinute: 'asc' }] }),
    db.scheduleException.findMany({ where: { lawyerId }, orderBy: [{ date: 'asc' }, { startMinute: 'asc' }] }),
  ]);
  return { hours, exceptions };
}

export async function saveHours(userId: number, body: Record<string, unknown>) {
  const { startMinute, endMinute } = interval(body);
  const weekday = integer(body.weekday, 1, 7);
  const step = integer(body.step, 1, 1440);
  const id = body.id === undefined ? undefined : integer(body.id, 1, 2147483647);
  if (!Array.isArray(body.breaks) || body.breaks.length > 24) throw new BadRequestException('INVALID_SCHEDULE');
  const breaks = body.breaks.map(interval).sort((a, b) => a.startMinute - b.startMinute);
  if (breaks.some((pause, i) => pause.startMinute < startMinute || pause.endMinute > endMinute ||
    (i > 0 && breaks[i - 1].endMinute > pause.startMinute))) throw new BadRequestException('INVALID_BREAKS');
  const lawyerId = await profileId(userId);
  return db.$transaction(async tx => {
    await lockLawyer(tx, lawyerId);
    if (id && !await tx.workSchedule.findFirst({ where: { id, lawyerId } })) throw new NotFoundException('SCHEDULE_NOT_FOUND');
    const existing = await tx.workSchedule.findMany({ where: { lawyerId, weekday, ...(id ? { id: { not: id } } : {}) } });
    if (existing.some(row => overlaps({ start: row.startMinute, end: row.endMinute }, { start: startMinute, end: endMinute })))
      throw new ConflictException('HOURS_OVERLAP');
    const data = { weekday, startMinute, endMinute, step };
    return id ? tx.workSchedule.update({ where: { id }, data: { ...data, breaks: { deleteMany: {}, create: breaks } } })
      : tx.workSchedule.create({ data: { ...data, lawyerId, breaks: { create: breaks } } });
  });
}

export async function addException(userId: number, body: Record<string, unknown>) {
  const kind = body?.kind;
  if (kind !== 'DAY_OFF' && kind !== 'UNAVAILABLE' && kind !== 'EXTRA_HOURS')
    throw new BadRequestException('INVALID_SCHEDULE');
  const date = typeof body.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.date)
    ? DateTime.fromISO(body.date, { zone: 'utc' }) : null;
  if (!date?.isValid) throw new BadRequestException('INVALID_DATE');
  const description = typeof body.description === 'string' ? body.description.trim() : '';
  if (description.length > 250) throw new BadRequestException('INVALID_SCHEDULE');
  const times = kind === 'DAY_OFF' ? {} : interval(body);
  const step = kind === 'EXTRA_HOURS' ? integer(body.step, 1, 1440) : null;
  const lawyerId = await profileId(userId);
  return db.$transaction(async tx => {
    await lockLawyer(tx, lawyerId);
    return tx.scheduleException.create({ data: { lawyerId, kind, date: date.toJSDate(), description, step, ...times } });
  });
}

export async function deleteScheduleEntry(userId: number, id: number, exception: boolean) {
  const lawyerId = await profileId(userId);
  return db.$transaction(async tx => {
    await lockLawyer(tx, lawyerId);
    const where = { id, lawyerId };
    const result = exception ? await tx.scheduleException.deleteMany({ where }) : await tx.workSchedule.deleteMany({ where });
    if (!result.count) throw new NotFoundException('SCHEDULE_NOT_FOUND');
  });
}

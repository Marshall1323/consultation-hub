import { DateTime } from 'luxon';

export const zone = 'Europe/Kyiv';
export const leadTime = 12 * 60 * 60 * 1000;
const hour = 60 * 60 * 1000;
export type Interval = { start: number; end: number };
export type WorkInterval = {
  startMinute: number; endMinute: number; step: number;
  breaks: { startMinute: number; endMinute: number }[];
};
export type DayException = {
  kind: 'DAY_OFF' | 'UNAVAILABLE' | 'EXTRA_HOURS';
  startMinute: number | null; endMinute: number | null; step: number | null;
};
export const overlaps = (a: Interval, b: Interval) => a.start < b.end && b.start < a.end;
export const expiresAt = (start: number, now: number) => new Date(Math.min(now + 24 * hour, start - 2 * hour));

export function dateForSlots(value: string, now: number) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const day = DateTime.fromISO(value, { zone });
  const today = DateTime.fromMillis(now, { zone }).startOf('day');
  return day.isValid && day >= today && day < today.plus({ days: 31 }) ? day : null;
}

export function slots(day: DateTime, hours: WorkInterval[], duration: number, busy: Interval[], now: number, exceptions: DayException[] = []) {
  if (exceptions.some(item => item.kind === 'DAY_OFF')) return [];
  const at = (minute: number) => day.plus({ days: Math.floor(minute / 1440) })
    .set({ hour: Math.floor(minute % 1440 / 60), minute: minute % 60 }).toMillis();
  const blocked = [
    ...busy,
    ...hours.flatMap(range => range.breaks).map(pause => ({ start: at(pause.startMinute), end: at(pause.endMinute) })),
  ];
  const ranges = [...hours];
  for (const { kind, startMinute, endMinute, step } of exceptions) {
    if (startMinute === null || endMinute === null) continue;
    if (kind === 'UNAVAILABLE') blocked.push({ start: at(startMinute), end: at(endMinute) });
    if (kind === 'EXTRA_HOURS' && step) ranges.push({ startMinute, endMinute, step, breaks: [] });
  }
  const found = new Set<number>();
  for (const range of ranges) {
    if (range.step < 1) continue;
    for (let minute = range.startMinute; minute < range.endMinute; minute += range.step) {
      const start = at(minute);
      const candidate = { start, end: start + duration * 60000 };
      if (start < now + leadTime || candidate.end > at(range.endMinute)) continue;
      if (!blocked.some(interval => overlaps(candidate, interval))) found.add(start);
    }
  }
  return [...found].sort((a, b) => a - b).map(start => new Date(start).toISOString());
}

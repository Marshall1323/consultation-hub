import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DateTime } from 'luxon';
import { dateForSlots, expiresAt, overlaps, slots, zone } from './slots';

test('Adjacent intervals do not overlap', () => {
  assert.equal(overlaps({ start: 1, end: 2 }, { start: 2, end: 3 }), false);
});
test('Slots respect the step, duration, break and twelve-hour cutoff', () => {
  const day = DateTime.fromISO('2026-12-10', { zone });
  const now = day.set({ hour: 9 }).minus({ hours: 12 }).toMillis();
  const times = slots(day, [{ startMinute: 540, endMinute: 720, step: 15, breaks: [{ startMinute: 600, endMinute: 630 }] }], 45, [], now);
  assert.deepEqual(times.map(value => DateTime.fromISO(value, { zone }).toFormat('HH:mm')),
    ['09:00', '09:15', '10:30', '10:45', '11:00', '11:15']);
});
test('A reservation expires by the earlier deadline', () => {
  const hour = 3600000;
  assert.equal(+expiresAt(12 * hour, 0), 10 * hour);
  assert.equal(+expiresAt(30 * hour, 0), 24 * hour);
});
test('The initial booking window covers today and the next 30 days', () => {
  const now = DateTime.fromISO('2026-12-01', { zone }).toMillis();
  assert.ok(dateForSlots('2026-12-31', now));
  assert.equal(dateForSlots('2027-01-01', now), null);
  assert.equal(dateForSlots('2026-02-29', now), null);
});

test('Date exceptions apply before returning slots, with day off taking priority', () => {
  const day = DateTime.fromISO('2026-12-10', { zone });
  const now = day.minus({ days: 1 }).toMillis();
  const hours = [{ startMinute: 540, endMinute: 660, step: 30, breaks: [{ startMinute: 570, endMinute: 600 }] }];
  const exceptions = [
    { kind: 'EXTRA_HOURS' as const, startMinute: 660, endMinute: 780, step: 30 },
    { kind: 'UNAVAILABLE' as const, startMinute: 630, endMinute: 690, step: null },
  ];
  const available = slots(day, hours, 30, [], now, exceptions);
  assert.deepEqual(available.map(value => DateTime.fromISO(value, { zone }).toFormat('HH:mm')), ['09:00', '10:00', '11:30', '12:00', '12:30']);
  assert.deepEqual(slots(day, hours, 30, [], now, [...exceptions, {
    kind: 'DAY_OFF', startMinute: null, endMinute: null, step: null,
  }]), []);
});

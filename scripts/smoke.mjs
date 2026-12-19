import assert from 'node:assert/strict';

const base = process.env.CONSULTSLOT_API || 'http://127.0.0.1:3001/api';
async function call(path, { session, body } = {}) {
  return fetch(base + path, {
    method: body ? 'POST' : 'GET',
    headers: { ...(session ? { Cookie: session } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
}
async function login(email, password) {
  const response = await call('/auth', { body: { email, password } });
  assert.equal(response.status, 200);
  return response.headers.get('set-cookie').split(';')[0];
}

const catalog = await (await call('/lawyers')).json();
const offers = catalog.find(item => item.user.name === 'Олена Коваль').offers.filter(offer => offer.name === 'Консультація із сімейного права');
const client = await login('client@consultslot.test', 'DemoClient2026!');
const lawyer = await login('olena@consultslot.test', 'DemoLawyer2026!');
const outsider = await login('andrii@consultslot.test', 'DemoLawyer2026!');
const getTimes = async (day, offer = offers[0]) => (await call(`/offers/${offer.id}/slots?date=${day}`, { session: client })).json();
const myBookings = async () => (await call('/bookings', { session: client })).json();
const post = (path, session, body = {}) => call(path, { session, body });
assert.equal((await call('/schedule', { session: client })).status, 403);
let first = [];
let date;
for (let shift = 1; shift < 15 && first.length < 5; shift++) {
  date = new Date(Date.now() + shift * 86400000).toISOString().slice(0, 10);
  first = await (await call(`/offers/${offers[0].id}/slots?date=${date}`, { session: client })).json();
}
assert.ok(first.length >= 5);
const requests = await Promise.all(offers.map(offer => call('/bookings', {
  session: client, body: { offerId: offer.id, startAt: first[0] },
})));
assert.deepEqual(requests.map(response => response.status).sort(), [201, 409]);
const reservation = await requests.find(response => response.status === 201).json();
assert.equal(reservation.status, 'PENDING');
assert.equal((await post(`/bookings/${reservation.id}/cancel`, client)).status, 409);
const stillFree = await (await call(`/offers/${offers[1].id}/slots?date=${date}`, { session: client })).json();
assert.ok(!stillFree.includes(first[0]));
const professional = await (await call('/professional', { session: lawyer })).json();
const meeting = reservation.format === 'online' ? 'https://example.test/consultation' : professional.officeAddress;
assert.equal((await call(`/bookings/${reservation.id}/decision`, {
  session: lawyer, body: { decision: 'CONFIRMED' },
})).status, 200);
assert.equal((await post(`/bookings/${reservation.id}/meeting`, lawyer, { meeting })).status, 204);
const mine = await myBookings();
assert.equal(mine.find(entry => entry.id === reservation.id).meeting, meeting);
assert.equal(mine.find(entry => entry.id === reservation.id).status, 'CONFIRMED');

const dayOffResponse = await post('/schedule/exceptions', lawyer, { date, kind: 'DAY_OFF' });
assert.equal(dayOffResponse.status, 201);
const dayOff = await dayOffResponse.json();
assert.deepEqual(await getTimes(date), []);
assert.equal((await myBookings()).find(row => row.id === reservation.id).status, 'CONFIRMED');
assert.equal((await post(`/schedule/exceptions/${dayOff.id}/remove`, outsider)).status, 404);
assert.equal((await post(`/schedule/exceptions/${dayOff.id}/remove`, lawyer)).status, 204);

const settings = await (await call('/schedule', { session: lawyer })).json();
const regular = settings.hours.find(row => row.weekday === 1);
const overlap = { weekday: regular.weekday, startMinute: regular.startMinute + 1, endMinute: regular.endMinute, step: 30, breaks: [] };
assert.equal((await post('/schedule/hours', lawyer, overlap)).status, 409);
assert.equal((await post('/schedule/hours', lawyer, { ...overlap, breaks: [{ startMinute: 0, endMinute: 20 }] })).status, 400);
const weekend = await post('/schedule/hours', lawyer, { weekday: 7, startMinute: 540, endMinute: 720, step: 15, breaks: [{ startMinute: 600, endMinute: 630 }] });
assert.equal(weekend.status, 201);
const { id: hoursId } = await weekend.json();
assert.equal((await post(`/schedule/hours/${hoursId}/remove`, lawyer)).status, 204);

const original = reservation.startAt;
const movePath = `/bookings/${reservation.id}/reschedule`;
const cancelPath = `/bookings/${reservation.id}/cancel`;
const [newTime] = await getTimes(date);
assert.ok(newTime);
const proposed = await post(movePath, client, { startAt: newTime });
assert.equal(proposed.status, 201);
const proposal = await proposed.json();
assert.equal((await myBookings()).find(row => row.id === reservation.id).startAt, original);
assert.ok(!(await getTimes(date, offers[1])).includes(newTime));
const acceptPath = `${movePath}/${proposal.id}/decision`;
assert.equal((await post(acceptPath, client, { decision: 'ACCEPTED' })).status, 403);
assert.equal((await post(acceptPath, lawyer, { decision: 'ACCEPTED' })).status, 204);
assert.equal((await myBookings()).find(row => row.id === reservation.id).startAt, newTime);
assert.ok((await getTimes(date)).includes(original));

const secondMove = await post(movePath, lawyer, { startAt: original });
assert.equal(secondMove.status, 201);
assert.ok(!(await getTimes(date)).includes(original));
assert.equal((await post(cancelPath, outsider)).status, 404);
assert.equal((await post(cancelPath, client)).status, 204);
const cancelled = (await myBookings()).find(row => row.id === reservation.id);
assert.equal(cancelled.status, 'CANCELLED');
assert.equal(cancelled.reschedules[0].status, 'CANCELLED');
const reopened = await getTimes(date);
assert.ok(reopened.includes(original) && reopened.includes(newTime));
console.log('Catalog, sessions, competing bookings, schedule rules, cross-role rescheduling and atomic cancellation passed.');

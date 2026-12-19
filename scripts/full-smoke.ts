import assert from 'node:assert/strict';
import { db } from '../server/db';

const root = process.env.CONSULTSLOT_API || 'http://127.0.0.1:3001/api';
async function request(path: string, cookie?: string, body?: object, status = 200) {
  const response = await fetch(root + path, {
    method: body ? 'POST' : 'GET',
    headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const raw = await response.text();
  assert.equal(response.status, status, `${path}: ${raw}`);
  return { data: raw ? JSON.parse(raw) : null, cookie: response.headers.get('set-cookie')?.split(';')[0] };
}

try {
  const admin = (await request('/auth', undefined, { email: 'admin@consultslot.test', password: 'DemoAdmin2026!' })).cookie!;
  const lawyer = (await request('/auth', undefined, { email: 'olena@consultslot.test', password: 'DemoLawyer2026!' })).cookie!;
  const andrii = (await request('/auth', undefined, { email: 'andrii@consultslot.test', password: 'DemoLawyer2026!' })).data;
  const directory = async () => (await request('/lawyers')).data;
  assert.ok((await directory()).some((row: { user: { name: string } }) => row.user.name === 'Андрій Мельник'));
  await request('/home?page=1');
  await request(`/admin/accounts/${andrii.id}`, admin, { blocked: true }, 204);
  try {
    assert.ok(!(await directory()).some((row: { user: { name: string } }) => row.user.name === 'Андрій Мельник'));
    assert.ok(!(await request('/home?page=1')).data.lawyers.some((row: { user: { name: string } }) => row.user.name === 'Андрій Мельник'));
  } finally {
    await request(`/admin/accounts/${andrii.id}`, admin, { blocked: false }, 204);
  }
  assert.ok((await directory()).some((row: { user: { name: string } }) => row.user.name === 'Андрій Мельник'));
  const clientSession = await request('/auth', undefined, { email: 'client@consultslot.test', password: 'DemoClient2026!' });
  const client = clientSession.cookie!;
  const suffix = Date.now().toString(36);
  await request('/admin/accounts', client, undefined, 403);
  await request('/professional', client, undefined, 403);
  const direction = (await request('/admin/categories', admin, { name: 'Напрям ' + suffix, nameEn: 'Practice ' + suffix, active: true }, 201)).data;
  assert.ok((await request('/categories')).data.some((row: { id: number }) => row.id === direction.id));
  const applicant = await request('/auth', undefined, { name: 'Новий юрист', email: `demo-${suffix}@example.test`, password: 'CheckedDemo123!', register: true });
  await request('/auth', undefined, { name: 'Duplicate', email: `demo-${suffix}@example.test`, password: 'CheckedDemo123!', register: true }, 409);
  const originalOffer = await db.lawyerService.findFirstOrThrow({ where: { format: 'online', lawyer: { user: { email: 'olena@consultslot.test' } } }, orderBy: { id: 'asc' } });
  const accountPage = (await request('/admin/accounts?page=1&role=CLIENT&status=active&q=client%40consultslot.test', admin)).data;
  assert.deepEqual(accountPage.items.map((item: { id: number }) => item.id), [clientSession.data.id]);
  assert.equal(accountPage.total, 1);
  const past = new Date(Date.now() - 172800000);
  const applicantHistory = await db.booking.create({ data: {
    offerId: originalOffer.id, clientId: applicant.data.id, startAt: past, endAt: new Date(+past + 3600000),
    expiresAt: past, price: originalOffer.price, format: 'online', status: 'CONFIRMED',
  } });
  let applicantBookingDate = '';
  let applicantBookingSlots: string[] = [];
  for (let days = 2; days < 15 && !applicantBookingSlots.length; days++) {
    applicantBookingDate = new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
    applicantBookingSlots = (await request('/offers/' + originalOffer.id + '/slots?date=' + applicantBookingDate, applicant.cookie)).data;
  }
  assert.ok(applicantBookingSlots[0], 'A future slot is available for the promotion regression');
  const precedingDay = new Date(Date.parse(applicantBookingDate) - 86400000).toISOString().slice(0, 10);
  const next = await request('/offers/' + originalOffer.id + '/slots?date=' + precedingDay + '&next=1', applicant.cookie);
  assert.equal(next.data.date, applicantBookingDate);
  const applicantBooking = (await request('/bookings', applicant.cookie, { offerId: originalOffer.id, startAt: applicantBookingSlots[0] }, 201)).data;
  const [persisted] = await db.$queryRaw<{ startMs: bigint }[]>`
    SELECT (extract(epoch FROM "startAt") * 1000)::bigint AS "startMs"
    FROM "Booking" WHERE id = ${applicantBooking.id}
  `;
  assert.equal(Number(persisted?.startMs), Date.parse(applicantBookingSlots[0]), 'PostgreSQL must store the selected instant');
  const applicantBookingIds = [applicantHistory.id, applicantBooking.id];
  const bookingIds = async () => (await request('/bookings', applicant.cookie)).data.map((row: { id: number }) => row.id);
  assert.deepEqual(await bookingIds(), applicantBookingIds, 'The client can see both appointments before promotion');

  const profile = { categoryId: direction.id, specialization: 'Сімейні спори', specializationEn: 'Family disputes',
    qualification: 'Магістр права', qualificationEn: 'Master of Laws', description: 'Досвід консультування', years: 7,
    formats: ['online', 'offline'], officeAddress: 'м. Київ, демонстраційний офіс' };
  await request('/lawyer-applications', applicant.cookie, { ...profile, officeAddress: '' }, 400);
  const application = (await request('/lawyer-applications', applicant.cookie, profile, 201)).data;
  await request('/lawyer-applications', applicant.cookie, profile, 409);
  assert.ok((await request('/admin/reviews', admin)).data.lawyers.some((row: { id: number }) => row.id === application.id));
  await request(`/admin/reviews/lawyer/${application.id}`, admin, { status: 'APPROVED' }, 204);
  assert.equal((await request('/me', applicant.cookie)).data.role, 'LAWYER');
  const promotedProfile = (await request('/professional', applicant.cookie)).data;
  assert.deepEqual(promotedProfile.formats, profile.formats);
  assert.equal(promotedProfile.officeAddress, profile.officeAddress);

  assert.deepEqual(await bookingIds(), applicantBookingIds, 'Promotion preserves access to existing client appointments');
  const applicantBookingPath = '/bookings/' + applicantBooking.id;
  await request(applicantBookingPath + '/decision', applicant.cookie, { decision: 'CONFIRMED' }, 404);
  await request(applicantBookingPath + '/decision', lawyer, { decision: 'CONFIRMED' });
  const confirmations = () => db.notification.count({ where: { bookingId: applicantBooking.id, kind: 'BOOKING_CONFIRMED' } });
  assert.equal(await confirmations(), 0);
  await request(applicantBookingPath + '/meeting', lawyer, { meeting: 'http://example.test/no' }, 400);
  const initialMeeting = 'https://example.test/confirmed';
  await request(applicantBookingPath + '/meeting', lawyer, { meeting: initialMeeting }, 204);
  assert.equal(await confirmations(), 2);
  assert.equal((await request('/bookings', applicant.cookie)).data.find((row: { id: number }) => row.id === applicantBooking.id)?.meeting, initialMeeting);
  const privateMeeting = 'https://example.test/promotion-check';
  await request(applicantBookingPath + '/meeting', applicant.cookie, { meeting: privateMeeting }, 404);
  await request(applicantBookingPath + '/meeting', lawyer, { meeting: privateMeeting }, 204);
  assert.equal(await confirmations(), 2);
  const applicantRecords = (await request('/bookings', applicant.cookie)).data;
  assert.equal(applicantRecords.find((row: { id: number }) => row.id === applicantBooking.id)?.meeting, privateMeeting);
  await request(applicantBookingPath + '/cancel', applicant.cookie, {}, 204);
  const providerRecords = (await request('/bookings', lawyer)).data;
  assert.equal(providerRecords.find((row: { id: number }) => row.id === applicantBooking.id)?.status, 'CANCELLED');

  const applicantRepeatPath = '/bookings/' + applicantHistory.id + '/repeat';
  const applicantRepeat = (await request(applicantRepeatPath, applicant.cookie, {}, 201)).data;
  assert.equal(applicantRepeat.status, 'NEEDS_DURATION');
  const applicantDurationPath = applicantRepeatPath + '/' + applicantRepeat.id + '/duration';
  await request(applicantDurationPath, applicant.cookie, { duration: 45 }, 404);
  await request(applicantDurationPath, lawyer, { duration: 45 }, 204);
  const applicantRepeatSlots = (await request(applicantRepeatPath + '/' + applicantRepeat.id + '/slots?date=' + applicantBookingDate, applicant.cookie)).data;
  assert.ok(applicantRepeatSlots.length, 'The promoted client can see slots for their follow-up');

  const offlineOffer = await db.lawyerService.findFirstOrThrow({ where: { lawyerId: originalOffer.lawyerId, format: 'offline' } });
  const offlineSlots = (await request('/offers/' + offlineOffer.id + '/slots?date=' + applicantBookingDate, client)).data;
  const offlineBooking = (await request('/bookings', client, { offerId: offlineOffer.id, startAt: offlineSlots[0] }, 201)).data;
  assert.equal(offlineBooking.meeting, null);
  assert.equal((await request('/bookings', client)).data.find((row: { id: number }) => row.id === offlineBooking.id)?.officeAddress, undefined);
  await request('/bookings/' + offlineBooking.id + '/decision', lawyer, { decision: 'CONFIRMED' });
  const configuredAddress = (await request('/professional', lawyer)).data.officeAddress;
  assert.ok(configuredAddress);
  await request('/bookings/' + offlineBooking.id + '/meeting', lawyer, { meeting: configuredAddress }, 204);
  assert.equal((await request('/bookings', client)).data.find((row: { id: number }) => row.id === offlineBooking.id)?.meeting, configuredAddress);
  const movePath = '/bookings/' + offlineBooking.id + '/reschedule';
  const moveSlot = (await request(movePath + '-slots?date=' + applicantBookingDate, client)).data.at(-1);
  assert.ok(moveSlot);
  const staleMove = (await request(movePath, client, { startAt: moveSlot }, 201)).data;
  await db.rescheduleRequest.update({ where: { id: staleMove.id }, data: {
    createdAt: new Date(Date.now() - 25 * 3600000), expiresAt: new Date(Date.now() - 3600000),
  } });
  await request(movePath, client, { startAt: moveSlot }, 201);
  const expiryRecipients = async () => db.notification.findMany({
    where: { bookingId: offlineBooking.id, kind: 'RESCHEDULE_EXPIRED' }, select: { userId: true },
  });
  const recipients = await expiryRecipients();
  assert.equal(recipients.length, 2);
  assert.equal(new Set(recipients.map(row => row.userId)).size, 2);
  await request('/notifications', client);
  assert.equal((await expiryRecipients()).length, 2);
  await request('/bookings/' + offlineBooking.id + '/cancel', client, {}, 204);
  const declined = (await request('/bookings', client, { offerId: offlineOffer.id, startAt: offlineSlots[0] }, 201)).data;
  await request('/bookings/' + declined.id + '/decision', lawyer, { decision: 'REJECTED' });

  await request('/professional', applicant.cookie, { ...profile, years: 8 }, 201);
  assert.equal((await request('/professional', applicant.cookie)).data.years, 8);

  const newService = { categoryId: direction.id, name: 'Нова консультація ' + suffix, nameEn: 'New consultation ' + suffix,
    description: 'Опис консультації', duration: 45, price: 970, formats: ['online', 'offline'] };
  const submitted = (await request('/professional/service-applications', applicant.cookie, newService, 201)).data;
  const denied = (await request('/professional/service-applications', applicant.cookie, { ...newService, name: 'Друга послуга ' + suffix }, 201)).data;
  assert.ok(!(await request('/services')).data.some((row: { name: string }) => row.name === newService.name));
  await request(`/admin/reviews/service/${denied.id}`, admin, { status: 'REJECTED', note: 'Переглянути опис' }, 204);
  await request(`/admin/reviews/service/${submitted.id}`, admin, { status: 'APPROVED' }, 204);
  const service = (await request('/services')).data.find((row: { name: string }) => row.name === newService.name);
  assert.ok(service);
  const professional = (await request('/professional', applicant.cookie)).data;
  assert.equal(professional.offers.length, 2);
  const online = professional.offers.find((row: { format: string }) => row.format === 'online');
  await request('/lawyers');
  await request('/home?page=1');
  await request(`/professional/offers/${online.id}`, applicant.cookie, { duration: 50, price: 1000, active: true }, 201);
  const listedOffer = (await request('/lawyers')).data
    .flatMap((row: { offers: { id: number; duration: number; price: string }[] }) => row.offers)
    .find((row: { id: number }) => row.id === online.id);
  assert.equal(listedOffer.duration, 50);
  assert.equal(Number(listedOffer.price), 1000);
  await request('/professional/offers', lawyer, { serviceId: service.id, duration: 30, price: 800, formats: ['online'] }, 201);
  await request('/professional/offers', lawyer, { serviceId: service.id, duration: 30, price: 800, formats: ['online'] }, 409);
  const summary = (await request('/admin/records?tab=bookings', admin)).data;
  assert.equal(summary.schedules.length, 0);
  assert.ok(summary.bookings.length > 0 && !('notifications' in summary.bookings[0]));
  const detail = (await request('/admin/records?tab=bookings&detail=' + summary.bookings[0].id, admin)).data;
  assert.equal(detail.bookings.length, 1);
  assert.ok(Array.isArray(detail.bookings[0].notifications));
  const records = (await request('/admin/records?tab=schedules', admin)).data;
  assert.equal(records.bookings.length, 0);
  assert.ok(records.schedules.some((row: { offers: { id: number; duration: number }[] }) =>
    row.offers.some(offer => offer.id === online.id && offer.duration === 50)));
  assert.ok((await request('/home?page=1')).data.categories.some((row: { id: number }) => row.id === direction.id));
  await request('/lawyers');
  await request('/admin/categories', admin, { id: direction.id, name: direction.name, nameEn: direction.nameEn, active: false }, 201);
  assert.ok(!(await request('/home?page=1')).data.categories.some((row: { id: number }) => row.id === direction.id));
  assert.ok(!(await request('/lawyers')).data.some((row: { id: number }) => row.id === professional.id));
  assert.ok(!(await request('/categories')).data.some((row: { id: number }) => row.id === direction.id));
  assert.ok(!(await request('/services')).data.some((row: { id: number }) => row.id === service.id));
  await request(`/admin/accounts/${applicant.data.id}`, admin, { blocked: true }, 204);
  await request('/professional', applicant.cookie, undefined, 401);
  await request(`/admin/accounts/${applicant.data.id}`, admin, { blocked: false }, 204);
  assert.equal((await request('/auth', undefined, { email: `demo-${suffix}@example.test`, password: 'CheckedDemo123!' })).data.role, 'LAWYER');

  const previous = await db.booking.create({ data: {
    offerId: originalOffer.id, clientId: clientSession.data.id, startAt: past, endAt: new Date(+past + 3600000),
    expiresAt: past, price: originalOffer.price, format: 'online', status: 'CONFIRMED',
  } });
  const expired = await db.booking.create({ data: {
    offerId: originalOffer.id, clientId: clientSession.data.id, startAt: new Date(Date.now() + 86400000),
    endAt: new Date(Date.now() + 90000000), expiresAt: past, price: originalOffer.price, format: 'online',
  } });
  const base = `/bookings/${previous.id}/repeat`;
  const repeat = (await request(base, client, {}, 201)).data;
  assert.equal(repeat.status, 'NEEDS_DURATION');
  const items = (await request('/notifications', client)).data;
  assert.ok(items.some((item: { kind: string; bookingId: number }) => item.kind === 'BOOKING_EXPIRED' && item.bookingId === expired.id));
  const notify = items.find((item: { kind: string; bookingId: number }) => item.kind === 'REPEAT_REQUESTED' && item.bookingId === previous.id);
  assert.ok(notify);
  await request(`/notifications/${notify.id}/read`, client, {}, 204);
  assert.ok((await db.notification.findUniqueOrThrow({ where: { id: notify.id } })).readAt);
  await request(`${base}/${repeat.id}/duration`, lawyer, { duration: 50 }, 204);
  let date = '';
  let itemsForDay: string[] = [];
  for (let days = 1; days < 15 && !itemsForDay.length; days++) {
    date = new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
    itemsForDay = (await request(`${base}/${repeat.id}/slots?date=${date}`, client)).data;
  }
  const startAt = itemsForDay[0];
  assert.ok(startAt);
  await request(`${base}/${repeat.id}/slots`, client, { startAt }, 204);
  await request('/bookings', client, { offerId: originalOffer.id, startAt }, 409);
  await request(`${base}/${repeat.id}/decision`, client, { decision: 'ACCEPTED' }, 403);
  await request(`${base}/${repeat.id}/decision`, lawyer, { decision: 'ACCEPTED' }, 400);
  await request(`${base}/${repeat.id}/decision`, lawyer, { decision: 'ACCEPTED', meeting: 'https://example.test/follow-up' }, 204);
  const followUp = await db.booking.findFirstOrThrow({ where: { previousBookingId: previous.id } });
  assert.equal(+followUp.endAt - +followUp.startAt, 50 * 60000);
  assert.equal(followUp.meeting, 'https://example.test/follow-up');

  await request(base, lawyer, { duration: 45 }, 400);
  const second = (await request(base, lawyer, { duration: 45, meeting: 'https://example.test/lawyer-follow-up' }, 201)).data;
  const rest = (await request(`${base}/${second.id}/slots?date=${date}`, lawyer)).data;
  assert.ok(rest.length);
  await request(`${base}/${second.id}/slots`, lawyer, { startAt: rest[0] }, 204);
  const beforeAccept = (await request('/bookings', client)).data.find((row: { id: number }) => row.id === previous.id);
  assert.equal(beforeAccept.repeatRequests[0].meeting, undefined);
  await request(`${base}/${second.id}/decision`, client, { decision: 'REJECTED' }, 204);
  assert.ok((await request(`/offers/${originalOffer.id}/slots?date=${date}`, client)).data.includes(rest[0]));
  const third = (await request(base, lawyer, { duration: 45, meeting: 'https://example.test/another-follow-up' }, 201)).data;
  await request(`${base}/${third.id}/slots`, lawyer, { startAt: rest[0] }, 204);
  await request(`${base}/${third.id}/decision`, client, { decision: 'ACCEPTED' }, 204);
  assert.ok((await request('/bookings', client)).data.some((row: { previousBookingId?: number; meeting?: string }) =>
    row.previousBookingId === previous.id && row.meeting === 'https://example.test/another-follow-up'));

  const competingClient = await request('/auth', undefined, {
    name: 'Клієнт із зайнятим часом', email: 'calendar-' + suffix + '@example.test', password: 'CheckedDemo123!', register: true,
  });
  const andriiOffer = await db.lawyerService.findFirstOrThrow({ where: { format: 'online', lawyer: { userId: andrii.id } } });
  const busyClient = competingClient.cookie!;
  const offerSlots = async (id: number, day: string): Promise<string[]> =>
    (await request('/offers/' + id + '/slots?date=' + day, busyClient)).data;
  let conflictDate = '';
  let common: string[] = [];
  for (let days = 7; days < 20 && !common.length; days++) {
    conflictDate = new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
    const [a, b] = await Promise.all([offerSlots(originalOffer.id, conflictDate), offerSlots(andriiOffer.id, conflictDate)]);
    common = a.filter(time => b.includes(time));
  }
  const overlapStart = common[0];
  assert.ok(overlapStart, 'The demo lawyers must have an available start time in common');
  const requests = await Promise.all([originalOffer.id, andriiOffer.id].map(offerId => fetch(root + '/bookings', {
    method: 'POST', headers: { Cookie: busyClient, 'Content-Type': 'application/json' },
    body: JSON.stringify({ offerId, startAt: overlapStart }),
  })));
  assert.deepEqual(requests.map(item => item.status).sort(), [201, 409]);
  const won = await requests.find(item => item.status === 201)!.json();
  assert.equal((await requests.find(item => item.status === 409)!.json()).message, 'CLIENT_TIME_OVERLAP');
  const otherOfferId = won.offerId === originalOffer.id ? andriiOffer.id : originalOffer.id;
  assert.ok((await offerSlots(otherOfferId, conflictDate)).includes(overlapStart));
  assert.equal(await db.booking.count({ where: { clientId: competingClient.data.id } }), 1);
  const offer = { offerId: otherOfferId, startAt: overlapStart };
  const warning = await request('/bookings', busyClient, { ...offer, acceptClientOverlap: 'true' }, 409);
  assert.equal(warning.data.message, 'CLIENT_TIME_OVERLAP');
  await request('/bookings', busyClient, { ...offer, acceptClientOverlap: true }, 201);
  assert.equal(await db.booking.count({ where: { clientId: competingClient.data.id } }), 2);
  const unavailable = await request('/bookings', client, { ...offer, acceptClientOverlap: true }, 409);
  assert.equal(unavailable.data.message, 'SLOT_TAKEN');
  console.log('Client calendar: overlap warned before saving, explicit consent allowed two lawyers, and lawyer collisions remain blocked.');

  console.log('Full FR checks: admin moderation, category visibility, service terms, pre-promotion bookings, session revocation, follow-ups from both roles, expired reserves and notifications passed.');
} finally {
  await db.$disconnect();
}

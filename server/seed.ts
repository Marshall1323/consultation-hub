import { db } from './db';
import { passwordHash } from './auth';
import { demoLawyers } from './demo-lawyers';
import { seedDemoAvatars } from './demo-avatars';

try {
  const initialEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const initialPassword = process.env.ADMIN_PASSWORD;
  if (initialEmail || initialPassword) {
    if (!initialEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(initialEmail) || !initialPassword || initialPassword.length < 12 || initialPassword.length > 128)
      throw new Error('Provide an ADMIN_EMAIL and an ADMIN_PASSWORD of 12–128 characters.');
    const existing = await db.user.findUnique({ where: { email: initialEmail } });
    if (existing && existing.role !== 'ADMIN') throw new Error('ADMIN_EMAIL belongs to an existing non-admin account.');
    if (!existing) await db.user.create({ data: {
      email: initialEmail, name: 'Адміністратор ConsultSlot', role: 'ADMIN', passwordHash: passwordHash(initialPassword),
    } });
  }
  if (process.env.DEMO_SEED === 'true') {
    await db.user.upsert({
      where: { email: 'admin@consultslot.test' }, update: {},
      create: { email: 'admin@consultslot.test', name: 'Адміністратор ConsultSlot', role: 'ADMIN', passwordHash: passwordHash('DemoAdmin2026!') },
    });
    await db.user.upsert({
      where: { email: 'client@consultslot.test' }, update: {},
      create: { email: 'client@consultslot.test', name: 'Марта Гриценко', passwordHash: passwordHash('DemoClient2026!') },
    });
    for (const record of demoLawyers) {
      const category = await db.legalCategory.upsert({
        where: { name: record.area }, update: {},
        create: { name: record.area, nameEn: record.areaEn },
      });
      const service = await db.service.upsert({
        where: { categoryId_name: { categoryId: category.id, name: record.service } }, update: {},
        create: { categoryId: category.id, name: record.service, nameEn: record.serviceEn, description: record.description, descriptionEn: record.descriptionEn },
      });
      const account = await db.user.upsert({
        where: { email: record.email }, update: {},
        create: {
          email: record.email, name: record.name, role: 'LAWYER', passwordHash: passwordHash('DemoLawyer2026!'),
          profile: { create: {
            area: record.area, areaEn: record.areaEn, qualification: 'Магістр права', qualificationEn: 'Master of Laws',
            categoryId: category.id, specialization: record.area, specializationEn: record.areaEn,
            years: record.years, description: record.description, descriptionEn: record.descriptionEn,
            formats: record.formats, officeAddress: record.officeAddress,
            offers: { create: record.formats.map(format => ({
              serviceId: service.id, name: record.service, nameEn: record.serviceEn, format, duration: record.duration, price: record.price,
            })) },
            hours: { create: [1, 2, 3, 4, 5].map(weekday => ({
              weekday, startMinute: 540, endMinute: 1020, step: 30,
              breaks: { create: { startMinute: 720, endMinute: 780 } },
            })) },
          } },
        },
      });
      if (account.role !== 'LAWYER') continue;
      await db.$transaction(async tx => {
        const profile = await tx.lawyerProfile.findUnique({
          where: { userId: account.id }, select: { id: true, formats: true, officeAddress: true },
        });
        if (!profile || (profile.officeAddress && profile.officeAddress !== 'Демонстраційний офіс · м. Київ')) return;
        await tx.lawyerProfile.update({
          where: { id: profile.id },
          data: { officeAddress: record.officeAddress, formats: [...new Set([...profile.formats, 'offline'])] },
        });
        await tx.lawyerService.createMany({ skipDuplicates: true, data: [{
          lawyerId: profile.id, serviceId: service.id, name: record.service, nameEn: record.serviceEn,
          format: 'offline', duration: record.duration, price: record.price,
        }] });
      });
    }
    await seedDemoAvatars();
  }
} finally {
  await db.$disconnect();
}

import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Headers, HttpCode, NotFoundException, Param, ParseIntPipe, Post, Query } from '@nestjs/common';
import { consultationLanguages } from '../consultation-languages';
import { requireUser } from './access';
import { db } from './db';
import { notify } from './events';
import type { Prisma } from './generated/client';
import { lockLawyer } from './schedule';
import { settleDue } from './lifecycle';
import { invalidatePublicDirectory } from './public-directory-cache';

type Fields = Record<string, unknown>;
const person = { id: true, name: true, email: true, role: true, blocked: true } as const;

function languagePreferences(body: Fields, required = false) {
  const input = body.consultationLanguages;
  if (input === undefined) return {};
  const allowed = consultationLanguages.map(([code]) => code as string);
  if (!Array.isArray(input) || input.length > allowed.length || (required && !input.length) ||
      input.some(code => typeof code !== 'string' || !allowed.includes(code)))
    throw new BadRequestException('INVALID_CONSULTATION_LANGUAGES');
  return { consultationLanguages: [...new Set(input)] as string[] };
}

function documentLinks(input: unknown) {
  if (input === undefined) return [];
  if (!Array.isArray(input)) throw new BadRequestException('INVALID_QUALIFICATION_LINK');
  const links = input.map(value => {
    const address = typeof value === 'string' ? value.trim() : '';
    const url = URL.parse(address);
    if (!/^https:\/\//i.test(address) || /\s/.test(address) || !url || url.username || url.password)
      throw new BadRequestException('INVALID_QUALIFICATION_LINK');
    return url.href;
  });
  return [...new Set(links)];
}
function text(value: unknown, max: number, required = true) {
  const result = typeof value === 'string' ? value.trim() : '';
  if (result.length > max || (required && !result)) throw new BadRequestException('INVALID_FIELDS');
  return result;
}
function int(value: unknown, min: number, max: number) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max) throw new BadRequestException('INVALID_FIELDS');
  return value;
}
function enabled(value: unknown) {
  if (typeof value !== 'boolean') throw new BadRequestException('INVALID_FIELDS');
  return value;
}
function professional(body: Fields) {
  const specialization = text(body.specialization, 160);
  const qualification = text(body.qualification, 220);
  const description = text(body.description, 2000);
  return {
    specialization, specializationEn: text(body.specializationEn, 160, false) || specialization,
    qualification, qualificationEn: text(body.qualificationEn, 220, false) || qualification,
    description, descriptionEn: text(body.descriptionEn, 2000, false) || description,
    years: int(body.years, 0, 80),
  };
}
function terms(body: Fields) {
  const price = body.price;
  if (typeof price !== 'number' || !Number.isFinite(price) || price < 0 || price > 99999999.99)
    throw new BadRequestException('INVALID_FIELDS');
  return { duration: int(body.duration, 1, 1440), price: price.toFixed(2) };
}
function formats(body: Fields) {
  if (!Array.isArray(body.formats) || !body.formats.length || body.formats.length > 2 ||
    body.formats.some(format => format !== 'online' && format !== 'offline')) throw new BadRequestException('INVALID_FIELDS');
  return [...new Set(body.formats)] as string[];
}
function consultationPreferences(body: Fields) {
  const selected = formats(body);
  return { formats: selected, officeAddress: selected.includes('offline') ? text(body.officeAddress, 500) : null };
}
async function category(tx: Prisma.TransactionClient, id: unknown) {
  const row = await tx.legalCategory.findFirst({ where: { id: int(id, 1, 2147483647), active: true } });
  if (!row) throw new NotFoundException('CATEGORY_UNAVAILABLE');
  return row;
}
async function lawyerProfile(tx: Prisma.TransactionClient, userId: number) {
  const profile = await tx.lawyerProfile.findUnique({ where: { userId } });
  if (!profile) throw new NotFoundException('LAWYER_PROFILE_NOT_FOUND');
  return profile;
}
function review(body: Fields, reviewerId: number) {
  if (body.status !== 'APPROVED' && body.status !== 'REJECTED') throw new BadRequestException('INVALID_DECISION');
  return { status: body.status, reviewedAt: new Date(), reviewerId, reviewNote: text(body.note, 400, false) } as const;
}
async function unique<T>(write: () => Promise<T>) {
  try { return await write(); }
  catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002') throw new ConflictException('ALREADY_EXISTS');
    throw error;
  }
}

@Controller()
export class DirectoryController {
  @Get('categories')
  categories() {
    return db.legalCategory.findMany({ where: { active: true }, orderBy: { name: 'asc' } });
  }

  @Get('services')
  services() {
    return db.service.findMany({ where: { category: { active: true } }, include: { category: true }, orderBy: { name: 'asc' } });
  }

  @Get('lawyer-applications')
  async applications(@Headers('cookie') raw?: string) {
    const actor = await requireUser(raw, 'CLIENT');
    return db.lawyerApplication.findMany({
      where: { userId: actor.id }, include: { category: true }, orderBy: { id: 'desc' },
    });
  }

  @Post('lawyer-applications')
  async apply(@Body() body: Fields, @Headers('cookie') raw?: string) {
    const actor = await requireUser(raw, 'CLIENT');
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new BadRequestException('INVALID_FIELDS');
    const qualificationLinks = documentLinks(body.qualificationLinks);
    return unique(() => db.$transaction(async tx => {
      const direction = await category(tx, body.categoryId);
      return tx.lawyerApplication.create({ data: {
        ...professional(body), ...consultationPreferences(body), ...languagePreferences(body, true),
        userId: actor.id, categoryId: direction.id, qualificationLinks,
      } });
    }));
  }

  @Get('professional')
  async professional(@Headers('cookie') raw?: string) {
    const actor = await requireUser(raw, 'LAWYER');
    return db.lawyerProfile.findUnique({
      where: { userId: actor.id },
      include: {
        offers: { include: { service: true }, orderBy: { id: 'asc' } },
        serviceApplications: { orderBy: { id: 'desc' }, include: { category: true } },
      },
    });
  }

  @Post('professional')
  async saveProfile(@Body() body: Fields, @Headers('cookie') raw?: string) {
    const actor = await requireUser(raw, 'LAWYER');
    const result = await db.$transaction(async tx => {
      const direction = await category(tx, body.categoryId);
      const preferences = body.formats === undefined ? {} : consultationPreferences(body);
      const data = {
        ...professional(body), ...preferences, ...languagePreferences(body),
        categoryId: direction.id, area: direction.name, areaEn: direction.nameEn,
      };
      return tx.lawyerProfile.upsert({ where: { userId: actor.id }, create: { userId: actor.id, ...data }, update: data });
    });
    invalidatePublicDirectory();
    return result;
  }

  @Post('professional/service-applications')
  async submitService(@Body() body: Fields, @Headers('cookie') raw?: string) {
    const actor = await requireUser(raw, 'LAWYER');
    const name = text(body.name, 160);
    const description = text(body.description, 2000);
    return unique(() => db.$transaction(async tx => {
      const profile = await lawyerProfile(tx, actor.id);
      const direction = await category(tx, body.categoryId);
      if (await tx.service.findUnique({ where: { categoryId_name: { categoryId: direction.id, name } } }))
        throw new ConflictException('SERVICE_IN_CATALOG');
      return tx.serviceApplication.create({ data: {
        lawyerId: profile.id, categoryId: direction.id, name, description, ...terms(body),
        nameEn: text(body.nameEn, 160, false) || name, descriptionEn: text(body.descriptionEn, 2000, false) || description,
        formats: formats(body),
      } });
    }));
  }

  @Post('professional/offers')
  async addOffer(@Body() body: Fields, @Headers('cookie') raw?: string) {
    const actor = await requireUser(raw, 'LAWYER');
    const result = await unique(() => db.$transaction(async tx => {
      const profile = await lawyerProfile(tx, actor.id);
      await lockLawyer(tx, profile.id);
      const service = await tx.service.findFirst({ where: { id: int(body.serviceId, 1, 2147483647), category: { active: true } } });
      if (!service) throw new NotFoundException('SERVICE_UNAVAILABLE');
      return tx.lawyerService.createMany({ data: formats(body).map(format => ({
        lawyerId: profile.id, serviceId: service.id, name: service.name, nameEn: service.nameEn, ...terms(body), format,
      })) });
    }));
    invalidatePublicDirectory();
    return result;
  }

  @Post('professional/offers/:id')
  async updateOffer(@Param('id', ParseIntPipe) id: number, @Body() body: Fields, @Headers('cookie') raw?: string) {
    const actor = await requireUser(raw, 'LAWYER');
    const result = await db.$transaction(async tx => {
      const profile = await lawyerProfile(tx, actor.id);
      await lockLawyer(tx, profile.id);
      const updated = await tx.lawyerService.updateMany({ where: { id, lawyerId: profile.id }, data: { ...terms(body), active: enabled(body.active) } });
      if (!updated.count) throw new NotFoundException('OFFER_NOT_FOUND');
      return updated;
    });
    invalidatePublicDirectory();
    return result;
  }

  @Get('admin/reviews')
  async reviews(@Headers('cookie') raw?: string) {
    await requireUser(raw, 'ADMIN');
    const [lawyers, services] = await Promise.all([
      db.lawyerApplication.findMany({ include: { user: { select: person }, category: true }, orderBy: { id: 'desc' } }),
      db.serviceApplication.findMany({ include: { lawyer: { include: { user: { select: person } } }, category: true }, orderBy: { id: 'desc' } }),
    ]);
    return { lawyers, services };
  }

  @Post('admin/reviews/:kind/:id')
  @HttpCode(204)
  async review(@Param('kind') kind: string, @Param('id', ParseIntPipe) id: number, @Body() body: Fields, @Headers('cookie') raw?: string) {
    const actor = await requireUser(raw, 'ADMIN');
    const decision = review(body, actor.id);
    if (kind === 'lawyer') {
      await db.$transaction(async tx => {
        const updated = await tx.lawyerApplication.updateMany({ where: { id, status: 'PENDING' }, data: decision });
        if (!updated.count) throw new ConflictException('ALREADY_DECIDED');
        const application = await tx.lawyerApplication.findUniqueOrThrow({ where: { id }, include: { category: true } });
        if (decision.status === 'APPROVED') {
          if (!application.category.active) throw new ConflictException('CATEGORY_UNAVAILABLE');
          const promoted = await tx.user.updateMany({ where: { id: application.userId, role: 'CLIENT', blocked: false }, data: { role: 'LAWYER' } });
          if (!promoted.count) throw new ConflictException('ACCOUNT_UNAVAILABLE');
          const { specialization, specializationEn, qualification, qualificationEn, years, description, descriptionEn, categoryId } = application;
          await tx.lawyerProfile.create({ data: {
            userId: application.userId, specialization, specializationEn, qualification, qualificationEn, years,
            description, descriptionEn, categoryId, area: application.category.name, areaEn: application.category.nameEn,
            formats: application.formats, officeAddress: application.officeAddress, consultationLanguages: application.consultationLanguages,
          } });
        }
        await notify(tx, 'LAWYER_' + decision.status, [application.userId]);
      });
      if (decision.status === 'APPROVED') invalidatePublicDirectory();
      return;
    }
    if (kind !== 'service') throw new NotFoundException();
    await db.$transaction(async tx => {
      const updated = await tx.serviceApplication.updateMany({ where: { id, status: 'PENDING' }, data: decision });
      if (!updated.count) throw new ConflictException('ALREADY_DECIDED');
      const application = await tx.serviceApplication.findUniqueOrThrow({ where: { id }, include: { lawyer: true, category: true } });
      if (decision.status === 'APPROVED') {
        if (!application.category.active) throw new ConflictException('CATEGORY_UNAVAILABLE');
        const { categoryId, name, nameEn, description, descriptionEn, duration, price, lawyerId } = application;
        await lockLawyer(tx, lawyerId);
        const service = await tx.service.upsert({
          where: { categoryId_name: { categoryId, name } }, create: { categoryId, name, nameEn, description, descriptionEn }, update: {},
        });
        await tx.lawyerService.createMany({ data: application.formats.map(format => ({
          lawyerId, serviceId: service.id, name, nameEn: service.nameEn, duration, price, format,
        })), skipDuplicates: true });
      }
      await notify(tx, 'SERVICE_' + decision.status, [application.lawyer.userId]);
    });
    if (decision.status === 'APPROVED') invalidatePublicDirectory();
  }

  @Get('admin/categories')
  async adminCategories(@Headers('cookie') raw?: string) {
    await requireUser(raw, 'ADMIN');
    return db.legalCategory.findMany({ orderBy: { name: 'asc' } });
  }

  @Post('admin/categories')
  async saveCategory(@Body() body: Fields, @Headers('cookie') raw?: string) {
    await requireUser(raw, 'ADMIN');
    const name = text(body.name, 160);
    const data = { name, nameEn: text(body.nameEn, 160, false) || name, description: text(body.description, 500, false), active: enabled(body.active) };
    const result = await unique(async () => {
      if (body.id === undefined) return db.legalCategory.create({ data });
      const id = int(body.id, 1, 2147483647);
      const result = await db.legalCategory.updateMany({ where: { id }, data });
      if (!result.count) throw new NotFoundException('CATEGORY_UNAVAILABLE');
      return result;
    });
    invalidatePublicDirectory();
    return result;
  }

  @Get('admin/accounts')
  async accounts(@Query() params: Record<string, string>, @Headers('cookie') raw?: string) {
    await requireUser(raw, 'ADMIN');
    if (params.page !== undefined) {
      const { role, status } = params;
      const query = typeof params.q === 'string' ? params.q.trim() : '';
      const textFilter = { contains: query.replace(/[\\%_]/g, char => '\\' + char), mode: 'insensitive' as const };
      const where: Prisma.UserWhereInput = {
        ...(role === 'LAWYER' || role === 'CLIENT' || role === 'ADMIN' ? { role } : {}),
        ...(status === 'blocked' || status === 'active' ? { blocked: status === 'blocked' } : {}),
        ...(query && { OR: [{ name: textFilter }, { email: textFilter }] }),
      };
      const total = await db.user.count({ where });
      const pages = Math.max(1, Math.ceil(total / 20));
      const page = Math.min(pages, Math.max(1, Math.floor(Number(params.page)) || 1));
      const items = await db.user.findMany({ where, select: person, orderBy: { id: 'desc' }, skip: (page - 1) * 20, take: 20 });
      return { total, pages, page, items };
    }
    return db.user.findMany({ select: person, orderBy: { id: 'desc' } });
  }

  @Post('admin/accounts/:id')
  @HttpCode(204)
  async block(@Param('id', ParseIntPipe) id: number, @Body() body: Fields, @Headers('cookie') raw?: string) {
    const actor = await requireUser(raw, 'ADMIN');
    if (id === actor.id) throw new ForbiddenException('OWN_ACCOUNT');
    const blocked = enabled(body.blocked);
    await db.$transaction(async tx => {
      const updated = await tx.user.updateMany({ where: { id }, data: { blocked } });
      if (!updated.count) throw new NotFoundException('ACCOUNT_UNAVAILABLE');
      if (blocked) await tx.session.deleteMany({ where: { userId: id } });
    });
    invalidatePublicDirectory();
  }

  @Get('admin/records')
  async adminRecords(@Query('tab') tab?: string, @Query('detail') detail?: string, @Headers('cookie') raw?: string) {
    await requireUser(raw, 'ADMIN');
    await settleDue();
    if (detail !== undefined && (!/^[1-9]\d*$/.test(detail) || Number(detail) > 2147483647)) throw new BadRequestException('INVALID_ID');
    const [bookings, schedules] = await Promise.all([
      tab === 'schedules' ? [] : db.booking.findMany({
        ...(detail && { where: { id: Number(detail) } }),
        include: {
          client: { select: person }, offer: { include: { lawyer: { include: { user: { select: person } } } } },
          ...((tab !== 'bookings' || detail) && {
          reschedules: { orderBy: { id: 'desc' } }, repeatRequests: { orderBy: { id: 'desc' } },
          notifications: { select: { id: true, kind: true, createdAt: true }, distinct: ['kind', 'createdAt'], orderBy: { id: 'asc' } },
          }),
        }, orderBy: { startAt: 'desc' },
      }),
      tab === 'bookings' ? [] : db.lawyerProfile.findMany({
        include: { user: { select: person }, hours: { include: { breaks: true }, orderBy: [{ weekday: 'asc' }, { startMinute: 'asc' }] },
          exceptions: { orderBy: { date: 'asc' } }, offers: { include: { service: { include: { category: true } } } } },
        orderBy: { id: 'asc' },
      }),
    ]);
    return { bookings, schedules };
  }
}

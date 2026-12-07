import { BadRequestException, Body, ConflictException, Controller, Get, Headers, HttpCode, Post, UnauthorizedException } from '@nestjs/common';
import { requireUser, sessionToken } from './access';
import { matchesPassword, passwordHash, tokenHash } from './auth';
import { db } from './db';
import { invalidatePublicDirectory } from './public-directory-cache';
import type { Prisma } from './generated/client';

const profileFields = { name: true, email: true } as const;

async function accountForChange(raw?: string) {
  const actor = await requireUser(raw);
  const account = await db.user.findFirst({
    where: { id: actor.id, blocked: false },
    select: { id: true, ...profileFields, role: true, passwordHash: true },
  });
  if (!account) throw new UnauthorizedException('SIGN_IN_REQUIRED');
  return account;
}

type Account = Awaited<ReturnType<typeof accountForChange>>;

function verifyPassword(value: unknown, account: Account) {
  if (typeof value !== 'string' || value.length < 8 || value.length > 128 ||
      !matchesPassword(value, account.passwordHash)) {
    throw new BadRequestException('INCORRECT_CURRENT_PASSWORD');
  }
}

async function updateAccount(account: Account, changes: Prisma.UserUpdateManyMutationInput, raw?: string) {
  const currentToken = raw ? sessionToken(raw) : undefined;
  if (!currentToken) throw new UnauthorizedException('SIGN_IN_REQUIRED');
  const currentSession = tokenHash(currentToken);
  await db.$transaction(async tx => {
    const updated = await tx.user.updateMany({
      where: {
        id: account.id, blocked: false, email: account.email, passwordHash: account.passwordHash,
        sessions: { some: { tokenHash: currentSession, expiresAt: { gt: new Date() } } },
      },
      data: changes,
    });
    if (updated.count !== 1) throw new UnauthorizedException('SIGN_IN_REQUIRED');
    if (changes.email || changes.passwordHash) {
      await tx.session.deleteMany({
        where: { userId: account.id, tokenHash: { not: currentSession } },
      });
    }
  });
}

@Controller('account/settings')
export class AccountSettingsController {
  @Get()
  async details(@Headers('cookie') raw?: string) {
    const actor = await requireUser(raw);
    return db.user.findUniqueOrThrow({ where: { id: actor.id }, select: profileFields });
  }

  @Post('profile')
  @HttpCode(200)
  async saveProfile(@Body() body: Record<string, unknown>, @Headers('cookie') raw?: string) {
    const account = await accountForChange(raw);
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (name.length < 2 || name.length > 100) throw new BadRequestException('INVALID_NAME');
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      throw new BadRequestException('INVALID_EMAIL');
    const emailChanged = email !== account.email;
    if (emailChanged) verifyPassword(body?.currentPassword, account);
    try {
      await updateAccount(account, { name, ...(emailChanged ? { email } : {}) }, raw);
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002')
        throw new ConflictException('EMAIL_EXISTS');
      throw error;
    }
    if (account.role === 'LAWYER' && name !== account.name) invalidatePublicDirectory();
    return { name, email };
  }

  @Post('password')
  @HttpCode(204)
  async changePassword(@Body() body: Record<string, unknown>, @Headers('cookie') raw?: string) {
    const account = await accountForChange(raw);
    const next = body?.newPassword;
    if (typeof next !== 'string' || next.length < 8 || next.length > 128)
      throw new BadRequestException('INVALID_NEW_PASSWORD');
    verifyPassword(body?.currentPassword, account);
    if (next === body.currentPassword) throw new BadRequestException('SAME_PASSWORD');
    await updateAccount(account, { passwordHash: passwordHash(next) }, raw);
  }
}

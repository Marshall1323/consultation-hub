import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { db } from './db';
import type { Role } from './generated/client';
import { tokenHash } from './auth';

export const sessionToken = (raw = '') => raw.match(/(?:^|;\s*)consultslot_session=([a-f0-9]{64})(?:;|$)/)?.[1];

export async function user(raw?: string) {
  const token = sessionToken(raw);
  if (!token) return null;
  const session = await db.session.findUnique({ where: { tokenHash: tokenHash(token) }, include: { user: true } });
  if (!session || session.expiresAt.getTime() <= Date.now() || session.user.blocked) return null;
  const { id, name, role, avatarUrl } = session.user;
  return { id, name, role, avatarUrl };
}

export async function requireUser(raw?: string, role?: Role) {
  const actor = await user(raw);
  if (!actor) throw new UnauthorizedException('SIGN_IN_REQUIRED');
  if (role && actor.role !== role) throw new ForbiddenException(role + '_ONLY');
  return actor;
}

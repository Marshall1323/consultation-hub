import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
export const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');
export const newToken = () => randomBytes(32).toString('hex');
export function passwordHash(password: string, salt = randomBytes(16).toString('hex')) {
  return salt + ':' + scryptSync(password, salt, 64).toString('hex');
}
export function matchesPassword(password: string, stored: string) {
  const left = Buffer.from(passwordHash(password, stored.split(':')[0]));
  const right = Buffer.from(stored);
  return left.length === right.length && timingSafeEqual(left, right);
}

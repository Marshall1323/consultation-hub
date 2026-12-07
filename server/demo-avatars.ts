import { readFile } from 'node:fs/promises';
import { db } from './db';
import { demoLawyers } from './demo-lawyers';
import { storeAvatar } from './avatar';

export async function seedDemoAvatars() {
  const entries = [
    ...demoLawyers.map(({ email }) => ({ email, role: 'LAWYER' as const })),
    { email: 'client@consultslot.test', role: 'CLIENT' as const },
    { email: 'admin@consultslot.test', role: 'ADMIN' as const },
  ];
  let added = 0;
  for (const [index, { email, role }] of entries.entries()) {
    const account = await db.user.findUnique({
      where: { email },
      select: { id: true, name: true, role: true, avatarUrl: true, blocked: true },
    });
    if (!account || account.role !== role || account.avatarUrl || account.blocked) continue;
    const filename = String(index + 1).padStart(2, '0') + '.jpg';
    const jpeg = await readFile(new URL('./demo-avatars/' + filename, import.meta.url));
    await storeAvatar(account, jpeg);
    added++;
  }
  return added;
}

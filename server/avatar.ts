import {
  BadRequestException, ConflictException, Controller, Get, Headers, HttpCode, NotFoundException, Param,
  Post, Res, StreamableFile, UploadedFile, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { requireUser, user } from './access';
import { db } from './db';
import { invalidatePublicDirectory } from './public-directory-cache';

const databaseStorage = !!process.env.VERCEL || process.env.AVATAR_STORAGE === 'database';
const avatarDirectory = resolve(process.env.CONSULTSLOT_AVATAR_DIR ?? join('uploads', 'avatars'));
const avatarRoute = '/api/avatars/';
const avatarFileName = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.jpg$/;
const maxAvatarBytes = 512 * 1024;

async function removeFile(url: string | null) {
  if (!url?.startsWith(avatarRoute)) return;
  const filename = url.slice(avatarRoute.length);
  if (!avatarFileName.test(filename)) return;
  await rm(join(avatarDirectory, filename), { force: true }).catch(error => console.error('Avatar file cleanup failed:', error.code));
}

type AvatarOwner = Awaited<ReturnType<typeof requireUser>>;

async function updateAvatar(previous: AvatarOwner, avatarUrl: string | null, jpeg?: Buffer) {
  if (databaseStorage) {
    await db.$transaction(async tx => {
      const result = await tx.user.updateMany({
        where: { id: previous.id, blocked: false, avatarUrl: previous.avatarUrl },
        data: { avatarUrl },
      });
      if (!result.count) throw new ConflictException('AVATAR_CHANGED');
      if (avatarUrl && jpeg) await tx.avatarFile.create({
        data: { filename: avatarUrl.slice(avatarRoute.length), content: new Uint8Array(jpeg) },
      });
      if (previous.avatarUrl?.startsWith(avatarRoute)) {
        await tx.avatarFile.deleteMany({ where: { filename: previous.avatarUrl.slice(avatarRoute.length) } });
      }
    });
    if (previous.role === 'LAWYER') invalidatePublicDirectory();
    return { avatarUrl };
  }
  const changed = await db.user.updateMany({
    where: { id: previous.id, blocked: false, avatarUrl: previous.avatarUrl },
    data: { avatarUrl },
  });
  if (changed.count !== 1) throw new ConflictException('AVATAR_CHANGED');
  if (previous.role === 'LAWYER') invalidatePublicDirectory();
  await removeFile(previous.avatarUrl);
  return { avatarUrl };
}

export async function storeAvatar(owner: AvatarOwner, jpeg: Buffer) {
  const filename = randomUUID() + '.jpg';
  const url = avatarRoute + filename;
  if (databaseStorage) return updateAvatar(owner, url, jpeg);
  await mkdir(avatarDirectory, { recursive: true });
  await writeFile(join(avatarDirectory, filename), jpeg, { flag: 'wx' });
  try { return await updateAvatar(owner, url); }
  catch (error) {
    await removeFile(url);
    throw error;
  }
}

@Controller()
export class AvatarController {
  @Post('account/settings/avatar')
  @HttpCode(200)
  @UseInterceptors(FileInterceptor('avatar', { limits: { fileSize: maxAvatarBytes, files: 1, fields: 0 } }))
  async upload(@UploadedFile() file: { mimetype: string; buffer: Buffer } | undefined, @Headers('cookie') raw?: string) {
    const owner = await requireUser(raw);
    const jpeg = file?.buffer;
    if (file?.mimetype !== 'image/jpeg' || !jpeg || jpeg.length < 5 ||
        jpeg[0] !== 0xff || jpeg[1] !== 0xd8 || jpeg[2] !== 0xff ||
        jpeg[jpeg.length - 2] !== 0xff || jpeg[jpeg.length - 1] !== 0xd9) {
      throw new BadRequestException('INVALID_AVATAR');
    }
    return storeAvatar(owner, jpeg);
  }

  @Post('account/settings/avatar/remove')
  @HttpCode(200)
  async remove(@Headers('cookie') raw?: string) {
    const owner = await requireUser(raw);
    return owner.avatarUrl ? updateAvatar(owner, null) : { avatarUrl: null };
  }

  @Get('avatars/:filename')
  async read(@Param('filename') filename: string, @Headers('cookie') raw: string | undefined,
    @Res({ passthrough: true }) response: { setHeader: (name: string, value: string) => void }) {
    if (!avatarFileName.test(filename)) throw new NotFoundException();
    const owner = await db.user.findFirst({
      where: { avatarUrl: avatarRoute + filename, blocked: false },
      select: { id: true, role: true, profile: { select: { id: true } } },
    });
    if (!owner || (!(owner.role === 'LAWYER' && owner.profile) && (await user(raw))?.id !== owner.id))
      throw new NotFoundException();
    const bytes = databaseStorage ? (await db.avatarFile.findUnique({ where: { filename } }))?.content : await readFile(join(avatarDirectory, filename)).catch(error => {
      if (error.code === 'ENOENT') throw new NotFoundException();
      throw error;
    });
    if (!bytes) throw new NotFoundException();
    response.setHeader('Cache-Control', 'private, no-cache');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    return new StreamableFile(Buffer.from(bytes), { type: 'image/jpeg' });
  }
}

import { StreamableFile } from '@nestjs/common';
import { promisify } from 'node:util';
import { gzip as compress } from 'node:zlib';

type Payload = { json: Buffer; gzip: Buffer };
type Entry = { expiresAt: number; pending: Promise<Payload> };
export type DirectoryRequest = {
  headers: { 'accept-encoding'?: string };
  acceptsEncodings(...encodings: string[]): string | false;
};
export type DirectoryResponse = {
  vary(header: string): void;
  setHeader(name: string, value: string): void;
};

const gzip = promisify(compress);
const entries = new Map<string, Entry>();
const maxEntries = 64;
const lifetime = 30_000;

export function invalidatePublicDirectory() {
  entries.clear();
}

export async function publicDirectoryResponse(
  key: string, load: () => PromiseLike<unknown>, request: DirectoryRequest, response: DirectoryResponse,
) {
  let entry = entries.get(key);
  if (!entry || entry.expiresAt <= Date.now()) {
    entries.delete(key);
    if (entries.size >= maxEntries) {
      const oldest = entries.keys().next().value;
      if (oldest !== undefined) entries.delete(oldest);
    }
    const pending = Promise.resolve().then(load).then(async data => {
      const json = Buffer.from(JSON.stringify(data));
      return { json, gzip: await gzip(json) };
    });
    const fresh = { expiresAt: Infinity, pending };
    entries.set(key, fresh);
    void pending.then(
      () => { fresh.expiresAt = Date.now() + lifetime; },
      () => { if (entries.get(key) === fresh) entries.delete(key); },
    );
    entry = fresh;
  }

  const payload = await entry.pending;
  const compressed = request.headers['accept-encoding'] && request.acceptsEncodings('gzip', 'identity') === 'gzip';
  const body = compressed ? payload.gzip : payload.json;
  response.vary('Accept-Encoding');
  response.setHeader('Cache-Control', 'no-cache');
  if (compressed) response.setHeader('Content-Encoding', 'gzip');
  return new StreamableFile(body, { type: 'application/json; charset=utf-8', length: body.length });
}

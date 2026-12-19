import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApp } from '../server/app';

async function initialize() {
  const app = await createApp();
  await app.init();
  return app.getHttpAdapter().getInstance();
}

let ready: ReturnType<typeof initialize> | undefined;
export default async function handler(req: IncomingMessage, res: ServerResponse) {
  ready ??= initialize().catch(error => {
    ready = undefined;
    throw error;
  });
  const handle = await ready;
  return handle(req, res);
}

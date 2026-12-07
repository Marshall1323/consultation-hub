import { readFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { defineConfig } from 'vite';
import type { Plugin } from 'vite';

function previewAssets(): Plugin {
  return {
    name: 'consultslot-preview-assets',
    async configurePreviewServer(server) {
      const directory = resolve(server.config.root, server.config.build.outDir, 'assets');
      const hashedBundle = /^[\w.-]+-[\w-]{8,}\.(js|css)$/;
      const names = (await readdir(directory, { withFileTypes: true }))
        .filter(file => file.isFile() && hashedBundle.test(file.name));
      const assets = new Map<string, { original: Buffer; compressed: Buffer; type: string }>(await Promise.all(names.map(async ({ name }) => {
        const original = await readFile(resolve(directory, name));
        const type = name.endsWith('.js') ? 'application/javascript; charset=utf-8' : 'text/css; charset=utf-8';
        return [`/assets/${name}`, { original, compressed: gzipSync(original), type }] as const;
      })));

      server.middlewares.use((request, response, next) => {
        const asset = assets.get(request.url?.split('?')[0] ?? '');
        if (!asset || (request.method !== 'GET' && request.method !== 'HEAD') || request.headers.range) {
          next();
          return;
        }
        const acceptsGzip = request.headers['accept-encoding']?.split(',').some(token => {
          const [encoding, ...parameters] = token.trim().split(';');
          return encoding.trim().toLowerCase() === 'gzip' &&
            !parameters.some(parameter => /^\s*q\s*=\s*0(?:\.0+)?\s*$/i.test(parameter));
        });
        const body = acceptsGzip ? asset.compressed : asset.original;
        response.setHeader('Content-Type', asset.type);
        response.setHeader('Content-Length', body.length);
        response.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        response.setHeader('Vary', 'Accept-Encoding');
        if (acceptsGzip) response.setHeader('Content-Encoding', 'gzip');
        response.end(request.method === 'HEAD' ? undefined : body);
      });
    },
  };
}

export default defineConfig({
  server: { port: 5173, proxy: { '/api': 'http://127.0.0.1:3001' } },
  plugins: [previewAssets()],
});

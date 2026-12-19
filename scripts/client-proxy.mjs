import { writeFile } from 'node:fs/promises';

const backend = new URL(process.env.API_ORIGIN);
if (backend.protocol !== 'https:' || backend.href !== backend.origin + '/') {
  throw new Error('API_ORIGIN must be the HTTPS origin of the API project');
}
await writeFile('dist/vercel.json', JSON.stringify({
  rewrites: [
    { source: '/api/:path*', destination: backend.origin + '/api/:path*' },
    { source: '/((?!api/|assets/).*)', destination: '/index.html' },
  ],
}, null, 2));

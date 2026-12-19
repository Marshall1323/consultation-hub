import { createApp } from './app';
import { settleDue } from './lifecycle';

const app = await createApp();
await app.listen(Number(process.env.PORT || 3001), '127.0.0.1');
setInterval(() => void settleDue().catch(error => console.error('Booking lifecycle:', error)), 60000).unref();

import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/client';

import { PrismaNeon } from '@prisma/adapter-neon';
import { neonConfig } from '@neondatabase/serverless';
import WebSocket from 'ws';

if (!process.env.DATABASE_URL) throw new Error('Set DATABASE_URL in .env');
const connectionString = process.env.DATABASE_URL;
const useNeon = process.env.DB_ADAPTER === 'neon' || new URL(connectionString).hostname.endsWith('.neon.tech');
if (useNeon) neonConfig.webSocketConstructor = WebSocket;
const config = { connectionString, options: '-c timezone=UTC' };
export const db = new PrismaClient({
  adapter: useNeon ? new PrismaNeon(config) : new PrismaPg(config),
});

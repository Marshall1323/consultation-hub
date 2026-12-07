import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/client';

if (!process.env.DATABASE_URL) throw new Error('Set DATABASE_URL in .env');
export const db = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: process.env.DATABASE_URL,
    // The adapter sends UTC timestamps without an offset. Interpret them as UTC on every connection.
    options: '-c timezone=UTC',
  }),
});

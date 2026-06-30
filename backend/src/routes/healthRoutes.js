import { prisma } from '../db/prisma.js';
import { redis } from '../db/redis.js';

export async function registerHealthRoutes(app) {
  app.get('/health', async () => {
    const dbOk = await prisma.$queryRaw`SELECT 1`.then(() => true).catch(() => false);
    const redisOk = redis.status === 'ready';
    return { ok: dbOk, db: dbOk, redis: redisOk, timestamp: new Date().toISOString() };
  });
}

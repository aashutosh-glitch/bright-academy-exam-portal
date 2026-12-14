import { env } from '../config/env.js';
import { prisma } from '../db/prisma.js';
import { redis } from '../db/redis.js';

export async function registerHealthRoutes(app) {
  app.get('/health', { config: { cors: { origin: env.frontendOrigins } } }, async () => {
    const [dbOk, redisOk] = await Promise.all([
      prisma.$queryRaw`SELECT 1`.then(() => true).catch(() => false),
      redis.ping()
    ]);
    return { ok: dbOk && (env.nodeEnv !== 'production' || redisOk), db: dbOk, redis: redisOk, timestamp: new Date().toISOString() };
  });
}

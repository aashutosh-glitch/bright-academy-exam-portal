import Redis from 'ioredis';
import { env } from '../config/env.js';

export const redis = new Redis(env.redisUrl, {
  lazyConnect: true,
  maxRetriesPerRequest: 2
});

redis.on('error', () => {
  // Connection errors are reported by connectRedis; keep ioredis from emitting noisy unhandled logs.
});

export async function connectRedis(logger) {
  try {
    await redis.connect();
    logger.info('Redis connected');
  } catch (error) {
    logger.warn({ error }, 'Redis unavailable; live presence and rate limits will fail until Redis is running');
  }
}

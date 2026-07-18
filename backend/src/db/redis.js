import Redis from 'ioredis';
import { env } from '../config/env.js';

export const redis = new Redis(env.redisUrl, {
  lazyConnect: true,
  connectTimeout: 3000,
  maxRetriesPerRequest: 2
});

redis.on('error', () => {
  // Connection errors are reported by connectRedis; keep ioredis from emitting noisy unhandled logs.
});

export async function connectRedis(logger) {
  if (env.nodeEnv !== 'production') {
    redis.connect()
      .then(() => logger.info('Redis connected'))
      .catch(error => logger.warn({ error }, 'Redis unavailable; continuing with local development fallback'));
    return;
  }

  try {
    await Promise.race([
      redis.connect(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('Redis connection timed out')), 4000))
    ]);
    logger.info('Redis connected');
  } catch (error) {
    logger.warn({ error }, 'Redis unavailable; live presence and rate limits will fail until Redis is running');
  }
}

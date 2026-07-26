import { env } from '../config/env.js';

let client = null;
const memoryStore = new Map();

async function loadRedis() {
  const mod = await import('ioredis');
  return mod.default;
}

export async function getRedisClient() {
  if (client) return client;
  const Redis = await loadRedis();
  client = new Redis(env.redisUrl, {
    lazyConnect: true,
    connectTimeout: 3000,
    maxRetriesPerRequest: 2
  });
  client.on('error', () => {
    // Connection errors are reported by connectRedis; keep ioredis from emitting noisy unhandled logs.
  });
  return client;
}

export const redis = {
  get status() {
    return client?.status || 'end';
  },
  async connect() {
    return (await getRedisClient()).connect();
  },
  disconnect() {
    if (client) client.disconnect();
  },
  async incr(...args) {
    if (env.nodeEnv !== 'production' && !client) {
      const key = args[0];
      const existing = memoryStore.get(key);
      const next = Number(existing?.value || 0) + 1;
      memoryStore.set(key, { value: next, expiresAt: existing?.expiresAt || 0 });
      return next;
    }
    return (await getRedisClient()).incr(...args);
  },
  async expire(...args) {
    if (env.nodeEnv !== 'production' && !client) {
      const [key, seconds] = args;
      const existing = memoryStore.get(key) || { value: 0 };
      memoryStore.set(key, {
        value: existing.value,
        expiresAt: Date.now() + Number(seconds || 0) * 1000
      });
      return 1;
    }
    return (await getRedisClient()).expire(...args);
  }
};

export async function connectRedis(logger) {
  if (env.nodeEnv !== 'production') {
    logger.warn('Redis skipped in local development; using in-memory fallback');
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

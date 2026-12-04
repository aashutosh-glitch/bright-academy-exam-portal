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
      if (existing?.expiresAt && existing.expiresAt <= Date.now()) memoryStore.delete(key);
      const current = memoryStore.get(key);
      const next = Number(current?.value || 0) + 1;
      memoryStore.set(key, { value: next, expiresAt: current?.expiresAt || 0 });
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
  },
  async incrWithExpiry(key, seconds) {
    if (env.nodeEnv !== 'production' && !client) {
      let existing = memoryStore.get(key);
      if (existing?.expiresAt && existing.expiresAt <= Date.now()) {
        memoryStore.delete(key);
        existing = null;
      }
      const next = Number(existing?.value || 0) + 1;
      memoryStore.set(key, {
        value: next,
        expiresAt: existing?.expiresAt || Date.now() + seconds * 1000
      });
      return next;
    }
    return (await getRedisClient()).eval(
      "local n = redis.call('INCR', KEYS[1]); if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]); end; return n",
      1,
      key,
      seconds
    );
  },
  async get(key) {
    if (env.nodeEnv !== 'production' && !client) {
      const entry = memoryStore.get(key);
      if (entry?.expiresAt && entry.expiresAt <= Date.now()) {
        memoryStore.delete(key);
        return null;
      }
      return entry?.value == null ? null : String(entry.value);
    }
    return (await getRedisClient()).get(key);
  },
  async set(key, value, seconds) {
    if (env.nodeEnv !== 'production' && !client) {
      memoryStore.set(key, { value: String(value), expiresAt: Date.now() + seconds * 1000 });
      return 'OK';
    }
    return (await getRedisClient()).set(key, value, 'EX', seconds);
  },
  async del(key) {
    if (env.nodeEnv !== 'production' && !client) return memoryStore.delete(key) ? 1 : 0;
    return (await getRedisClient()).del(key);
  },
  async deleteIfValue(key, value) {
    if (env.nodeEnv !== 'production' && !client) {
      const entry = memoryStore.get(key);
      return Boolean(entry && entry.expiresAt > Date.now() && entry.value === value && memoryStore.delete(key));
    }
    const deleted = await (await getRedisClient()).eval(
      "if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end return 0",
      1,
      key,
      value
    );
    return deleted === 1;
  },
  async clearLoginAttempts(email) {
    const suffix = `:${email}`;
    let deleted = 0;
    for (const key of memoryStore.keys()) {
      if (key.startsWith('login:') && key.endsWith(suffix)) {
        memoryStore.delete(key);
        deleted += 1;
      }
    }
    if (env.nodeEnv !== 'production' && !client) return deleted;

    const redisClient = await getRedisClient();
    let cursor = '0';
    do {
      const [next, keys] = await redisClient.scan(cursor, 'MATCH', 'login:*', 'COUNT', 100);
      const matching = keys.filter(key => key.endsWith(suffix));
      if (matching.length) deleted += await redisClient.del(...matching);
      cursor = next;
    } while (cursor !== '0');
    return deleted;
  }
};

export async function connectRedis(logger) {
  if (env.nodeEnv !== 'production') {
    logger.warn('Redis skipped in local development; using in-memory fallback');
    return;
  }

  let timeout;
  try {
    await Promise.race([
      redis.connect(),
      new Promise((_, reject) => {
        timeout = setTimeout(() => reject(new Error('Redis connection timed out')), 4000);
      })
    ]);
    logger.info('Redis connected');
  } catch (error) {
    redis.disconnect();
    logger.error({ error }, 'Redis unavailable');
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

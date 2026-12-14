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
    commandTimeout: 1500,
    maxRetriesPerRequest: 2,
    enableOfflineQueue: false,
    autoResendUnfulfilledCommands: false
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
  async ping() {
    return client?.status === 'ready' && await client.ping().then(value => value === 'PONG').catch(() => false);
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
  async getMany(keys) {
    if (!keys.length) return [];
    if (env.nodeEnv !== 'production' && !client) return Promise.all(keys.map(key => this.get(key)));
    return (await getRedisClient()).mget(...keys);
  },
  async releaseCounter(key) {
    if (env.nodeEnv !== 'production' && !client) {
      const entry = memoryStore.get(key);
      if (entry?.expiresAt > Date.now() && entry.value > 0) entry.value--;
      return;
    }
    await (await getRedisClient()).eval(
      "local n = tonumber(redis.call('GET', KEYS[1]) or '0'); if n > 0 then redis.call('DECR', KEYS[1]) end",
      1, key
    );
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
    return this.del(`login:account:${email}`);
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
  } catch {
    redis.disconnect();
    logger.error('Redis unavailable');
    throw new Error('Redis unavailable');
  } finally {
    clearTimeout(timeout);
  }
}

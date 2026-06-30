function required(name, fallback) {
  const value = process.env[name] ?? fallback;
  if (value === undefined || value === '') throw new Error(`Missing required env var: ${name}`);
  return value;
}

function numberEnv(name, fallback) {
  const value = Number(required(name, fallback));
  if (Number.isNaN(value)) throw new Error(`Invalid numeric env var: ${name}`);
  return value;
}

function boolEnv(name, fallback='false') {
  return String(required(name, fallback)).toLowerCase() === 'true';
}

function listEnv(name, fallback='') {
  return String(required(name, fallback)).split(',').map(value => value.trim()).filter(Boolean);
}

const nodeEnv = required('NODE_ENV', 'development');
const sessionSecret = required('SESSION_SECRET');
const cookieSecure = boolEnv('COOKIE_SECURE', nodeEnv === 'production' ? 'true' : 'false');
const frontendOrigins = listEnv('FRONTEND_ORIGINS', process.env.FRONTEND_ORIGIN || 'http://localhost:8765');

if (nodeEnv === 'production') {
  if (sessionSecret.length < 32) throw new Error('SESSION_SECRET must be at least 32 characters in production');
  if (!cookieSecure) throw new Error('COOKIE_SECURE must be true in production');
  if (frontendOrigins.some(origin => origin.includes('localhost') || origin.includes('127.0.0.1'))) {
    throw new Error('FRONTEND_ORIGINS must not contain localhost in production');
  }
}

export const env = {
  nodeEnv,
  host: required('HOST', '127.0.0.1'),
  port: numberEnv('PORT', '4000'),
  databaseUrl: required('DATABASE_URL'),
  redisUrl: required('REDIS_URL', 'redis://localhost:6379'),
  frontendOrigin: frontendOrigins[0],
  frontendOrigins,
  sessionCookieName: required('SESSION_COOKIE_NAME', 'ba_session'),
  sessionSecret,
  sessionTtlSeconds: numberEnv('SESSION_TTL_SECONDS', '28800'),
  cookieSecure,
  cookieDomain: process.env.COOKIE_DOMAIN || undefined,
  answerAutosaveMinIntervalMs: numberEnv('ANSWER_AUTOSAVE_MIN_INTERVAL_MS', '1200'),
  proctorHeartbeatTtlSeconds: numberEnv('PROCTOR_HEARTBEAT_TTL_SECONDS', '20'),
  maxLoginAttemptsPer15Min: numberEnv('MAX_LOGIN_ATTEMPTS_PER_15_MIN', '8'),
  globalRateLimitPerMinute: numberEnv('GLOBAL_RATE_LIMIT_PER_MINUTE', nodeEnv === 'production' ? '90' : '180'),
  authRateLimitPerMinute: numberEnv('AUTH_RATE_LIMIT_PER_MINUTE', nodeEnv === 'production' ? '20' : '60')
};

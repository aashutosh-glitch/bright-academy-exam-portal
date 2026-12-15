function required(name, fallback) {
  const value = process.env[name] ?? fallback;
  if (value === undefined || value === '') throw new Error(`Missing required env var: ${name}`);
  return value;
}

function numberEnv(name, fallback) {
  const value = Number(required(name, fallback));
  if (!Number.isSafeInteger(value) || value <= 0) throw new Error(`Expected a positive integer for ${name}`);
  return value;
}

function boolEnv(name, fallback='false') {
  return String(required(name, fallback)).toLowerCase() === 'true';
}

function listEnv(name, fallback='') {
  return String(required(name, fallback)).split(',').map(value => value.trim()).filter(Boolean);
}

const cspMode = required('CSP_MODE', 'enforce');
if (!['report-only', 'enforce'].includes(cspMode)) throw new Error('CSP_MODE must be report-only or enforce');
const proctorMaxViolations = numberEnv('PROCTOR_MAX_VIOLATIONS', '3');
if (proctorMaxViolations > 20) throw new Error('PROCTOR_MAX_VIOLATIONS must be between 1 and 20');

const nodeEnv = required('NODE_ENV', 'development');
const sessionSecret = required('SESSION_SECRET');
const totpEncryptionKey = process.env.TOTP_ENCRYPTION_KEY;
if (totpEncryptionKey && !/^[a-f0-9]{64}$/i.test(totpEncryptionKey)) throw new Error('TOTP_ENCRYPTION_KEY must be 64 hex characters');
const cookieSecure = boolEnv('COOKIE_SECURE', nodeEnv === 'production' ? 'true' : 'false');
const frontendOrigins = listEnv('FRONTEND_ORIGINS', process.env.FRONTEND_ORIGIN ||
  'http://localhost:8765,http://127.0.0.1:3000,http://localhost:3000,http://127.0.0.1:8790');

if (nodeEnv === 'production') {
  if (sessionSecret.length < 32) throw new Error('SESSION_SECRET must be at least 32 characters in production');
  if (/^(?:replace-with|change[-_ ]?me)\b/i.test(sessionSecret.trim())) {
    throw new Error('SESSION_SECRET must be replaced with a private production value');
  }
  if (!cookieSecure) throw new Error('COOKIE_SECURE must be true in production');
  if (!process.env.GMAIL_USER || !process.env.GMAIL_APP_PASSWORD) throw new Error('GMAIL_USER and GMAIL_APP_PASSWORD are required in production');
  if (/^replace-with\b/i.test(process.env.GMAIL_APP_PASSWORD.trim())) {
    throw new Error('GMAIL_APP_PASSWORD must be replaced with a private production value');
  }
  if (frontendOrigins.some(origin => origin.includes('localhost') || origin.includes('127.0.0.1'))) {
    throw new Error('FRONTEND_ORIGINS must not contain localhost in production');
  }
  if (!frontendOrigins.length || frontendOrigins.some(origin => {
    try {
      const url = new URL(origin);
      return url.protocol !== 'https:' || url.origin !== origin;
    } catch {
      return true;
    }
  })) throw new Error('FRONTEND_ORIGINS must contain valid HTTPS origins in production');
}

export const env = {
  nodeEnv,
  cspMode,
  proctorMaxViolations,
  host: required('HOST', '127.0.0.1'),
  port: numberEnv('PORT', '4000'),
  databaseUrl: required('DATABASE_URL'),
  redisUrl: required('REDIS_URL', nodeEnv === 'production' ? undefined : 'redis://localhost:6379'),
  frontendOrigin: frontendOrigins[0],
  frontendOrigins,
  trustedProxies: (process.env.TRUSTED_PROXIES || '').split(',').map(value => value.trim()).filter(Boolean),
  sessionCookieName: required('SESSION_COOKIE_NAME', 'ba_session'),
  sessionSecret,
  totpEncryptionKey,
  sessionTtlSeconds: numberEnv('SESSION_TTL_SECONDS', '28800'),
  cookieSecure,
  cookieDomain: process.env.COOKIE_DOMAIN || undefined,
  gmailUser: process.env.GMAIL_USER || '',
  gmailAppPassword: process.env.GMAIL_APP_PASSWORD || '',
  answerAutosaveMinIntervalMs: numberEnv('ANSWER_AUTOSAVE_MIN_INTERVAL_MS', '1200'),
  proctorHeartbeatTtlSeconds: numberEnv('PROCTOR_HEARTBEAT_TTL_SECONDS', '60'),
  maxLoginAttemptsPer15Min: numberEnv('MAX_LOGIN_ATTEMPTS_PER_15_MIN', '8'),
  globalRateLimitPerMinute: numberEnv('GLOBAL_RATE_LIMIT_PER_MINUTE', nodeEnv === 'production' ? '90' : '180'),
  authRateLimitPerMinute: numberEnv('AUTH_RATE_LIMIT_PER_MINUTE', nodeEnv === 'production' ? '20' : '60'),
  loginIpRateLimitPerMinute: numberEnv('LOGIN_IP_RATE_LIMIT_PER_MINUTE', '600'),
  sharedIpRateLimitPerMinute: numberEnv('SHARED_IP_RATE_LIMIT_PER_MINUTE', '6000'),
  maxRequestBodyBytes: numberEnv('MAX_REQUEST_BODY_BYTES', String(32 * 1024 * 1024)),
  maxImageDataBytes: numberEnv('MAX_IMAGE_DATA_BYTES', String(1_500_000)),
  maxProfileImageDataBytes: numberEnv('MAX_PROFILE_IMAGE_DATA_BYTES', String(750_000)),
  maxProctorMetadataBytes: numberEnv('MAX_PROCTOR_METADATA_BYTES', String(16_000)),
  answerSaveRateLimitPerMinute: numberEnv('ANSWER_SAVE_RATE_LIMIT_PER_MINUTE', nodeEnv === 'production' ? '45' : '120'),
  proctorEventRateLimitPerMinute: numberEnv('PROCTOR_EVENT_RATE_LIMIT_PER_MINUTE', nodeEnv === 'production' ? '45' : '120'),
  proctorHeartbeatRateLimitPerMinute: numberEnv('PROCTOR_HEARTBEAT_RATE_LIMIT_PER_MINUTE', nodeEnv === 'production' ? '90' : '180'),
  adminWriteRateLimitPerMinute: numberEnv('ADMIN_WRITE_RATE_LIMIT_PER_MINUTE', nodeEnv === 'production' ? '30' : '90')
};

import 'dotenv/config';

let env;
try {
  ({ env } = await import('../src/config/env.js'));
} catch (error) {
  console.error(`Production environment validation failed: ${error.message}`);
  process.exit(1);
}

const checks = [
  ['NODE_ENV', env.nodeEnv === 'production'],
  ['SESSION_SECRET length', env.sessionSecret.length >= 32],
  ['SESSION_SECRET is not a placeholder', !env.sessionSecret.toLowerCase().includes('replace-with')],
  ['GMAIL_USER configured', /^[^\s@]+@gmail\.com$/i.test(env.gmailUser) && !env.gmailUser.toLowerCase().startsWith('your-sender@')],
  ['GMAIL_APP_PASSWORD is not a placeholder', Boolean(env.gmailAppPassword) && !env.gmailAppPassword.toLowerCase().includes('replace-with')],
  ['COOKIE_SECURE', env.cookieSecure === true],
  ['FRONTEND_ORIGINS configured', env.frontendOrigins.length > 0],
  ['No localhost frontend origins', env.frontendOrigins.every(origin => !origin.includes('localhost') && !origin.includes('127.0.0.1'))],
  ['DATABASE_URL configured', Boolean(env.databaseUrl)],
  ['DATABASE_URL is not a placeholder', !env.databaseUrl.toLowerCase().includes('password@host')],
  ['REDIS_URL configured', Boolean(env.redisUrl)],
  ['REDIS_URL is not a placeholder', !env.redisUrl.toLowerCase().includes('host:6379')],
  ['MAX_REQUEST_BODY_BYTES is bounded', env.maxRequestBodyBytes >= 1_000_000 && env.maxRequestBodyBytes <= 40_000_000],
  ['MAX_IMAGE_DATA_BYTES is bounded', env.maxImageDataBytes > 0 && env.maxImageDataBytes <= 2_000_000],
  ['MAX_PROFILE_IMAGE_DATA_BYTES is bounded', env.maxProfileImageDataBytes > 0 && env.maxProfileImageDataBytes <= 1_000_000],
  ['MAX_VIDEO_DATA_BYTES is bounded', env.maxVideoDataBytes > 0 && env.maxVideoDataBytes <= 30_000_000],
  ['MAX_PROCTOR_METADATA_BYTES is bounded', env.maxProctorMetadataBytes > 0 && env.maxProctorMetadataBytes <= 32_000],
  ['ANSWER_SAVE_RATE_LIMIT_PER_MINUTE is bounded', env.answerSaveRateLimitPerMinute > 0 && env.answerSaveRateLimitPerMinute <= 120],
  ['PROCTOR_EVENT_RATE_LIMIT_PER_MINUTE is bounded', env.proctorEventRateLimitPerMinute > 0 && env.proctorEventRateLimitPerMinute <= 120],
  ['PROCTOR_HEARTBEAT_RATE_LIMIT_PER_MINUTE is bounded', env.proctorHeartbeatRateLimitPerMinute > 0 && env.proctorHeartbeatRateLimitPerMinute <= 180],
  ['ADMIN_WRITE_RATE_LIMIT_PER_MINUTE is bounded', env.adminWriteRateLimitPerMinute > 0 && env.adminWriteRateLimitPerMinute <= 120]
];

for (const name of ['SEED_ADMIN_PASSWORD', 'SEED_STUDENT_PASSWORD']) {
  if (process.env[name]) {
    checks.push([`${name} is not a placeholder`, !process.env[name].toLowerCase().includes('replace-with')]);
  }
}

const failed = checks.filter(([, ok]) => !ok);
if (failed.length) {
  console.error('Production environment validation failed:');
  failed.forEach(([name]) => console.error(`- ${name}`));
  process.exit(1);
}

console.log(JSON.stringify({
  ok: true,
  nodeEnv: env.nodeEnv,
  frontendOrigins: env.frontendOrigins,
  cookieSecure: env.cookieSecure,
  sessionTtlSeconds: env.sessionTtlSeconds
}, null, 2));

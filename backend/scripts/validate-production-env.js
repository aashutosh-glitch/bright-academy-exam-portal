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
  ['COOKIE_SECURE', env.cookieSecure === true],
  ['FRONTEND_ORIGINS configured', env.frontendOrigins.length > 0],
  ['No localhost frontend origins', env.frontendOrigins.every(origin => !origin.includes('localhost') && !origin.includes('127.0.0.1'))],
  ['DATABASE_URL configured', Boolean(env.databaseUrl)],
  ['DATABASE_URL is not a placeholder', !env.databaseUrl.toLowerCase().includes('password@host')],
  ['REDIS_URL configured', Boolean(env.redisUrl)],
  ['REDIS_URL is not a placeholder', !env.redisUrl.toLowerCase().includes('host:6379')]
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

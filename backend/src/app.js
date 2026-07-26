import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { env } from './config/env.js';
import { connectRedis, getRedisClient, redis } from './db/redis.js';
import { prisma } from './db/prisma.js';
import { attachUser } from './middleware/auth.js';
import { validateCsrf } from './middleware/csrf.js';
import { errorHandler } from './middleware/errorHandler.js';
import { registerAuthRoutes } from './routes/authRoutes.js';
import { registerProfileRoutes } from './routes/profileRoutes.js';
import { registerExamRoutes } from './routes/examRoutes.js';
import { registerGroupRoutes } from './routes/groupRoutes.js';
import { registerQuestionRoutes } from './routes/questionRoutes.js';
import { registerAttemptRoutes } from './routes/attemptRoutes.js';
import { registerReviewRoutes } from './routes/reviewRoutes.js';
import { registerProctorRoutes } from './routes/proctorRoutes.js';
import { registerUserRoutes } from './routes/userRoutes.js';
import { registerAuditRoutes } from './routes/auditRoutes.js';
import { registerBrandingRoutes } from './routes/brandingRoutes.js';
import { registerHealthRoutes } from './routes/healthRoutes.js';
import { registerProctorSocket } from './websocket/proctorSocket.js';

const require = createRequire(import.meta.url);
const Fastify = require('fastify');
const cookie = require('@fastify/cookie');
const cors = require('@fastify/cors');
const helmet = require('@fastify/helmet');
const rateLimit = require('@fastify/rate-limit');
const websocket = require('@fastify/websocket');

export async function buildApp() {
  const app = Fastify({
    logger: {
      level: env.nodeEnv === 'development' ? 'info' : 'warn'
    },
    trustProxy: env.nodeEnv === 'production',
    genReqId: () => crypto.randomUUID()
  });

  await connectRedis(app.log);

  await app.register(helmet, {
    contentSecurityPolicy: env.nodeEnv === 'production' ? {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", 'https://fonts.googleapis.com', "'unsafe-inline'"],
        fontSrc: ["'self'", 'https://fonts.gstatic.com'],
        imgSrc: ["'self'", 'data:'],
        connectSrc: ["'self'", ...env.frontendOrigins],
        frameAncestors: ["'none'"]
      }
    } : false,
    hsts: env.nodeEnv === 'production'
  });
  await app.register(cors, {
    origin(origin, callback) {
      if (!origin && env.nodeEnv !== 'production') return callback(null, true);
      if (env.frontendOrigins.includes(origin)) return callback(null, true);
      return callback(null, false);
    },
    methods: ['GET', 'HEAD', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    credentials: true
  });
  await app.register(cookie, { secret: env.sessionSecret });
  const rateLimitOptions = {
    max: env.globalRateLimitPerMinute,
    timeWindow: '1 minute',
    skipOnError: true
  };
  if (env.nodeEnv === 'production' && redis.status === 'ready') rateLimitOptions.redis = await getRedisClient();
  await app.register(rateLimit, rateLimitOptions);
  await app.register(websocket);

  app.addHook('preHandler', attachUser);
  app.addHook('preHandler', validateCsrf);
  app.setErrorHandler(errorHandler);

  await registerHealthRoutes(app);
  await registerBrandingRoutes(app, { prefix: '/api/branding' });
  await registerAuthRoutes(app, { prefix: '/api/auth' });
  await registerProfileRoutes(app, { prefix: '/api/profile' });
  await registerGroupRoutes(app, { prefix: '/api/groups' });
  await registerExamRoutes(app, { prefix: '/api/exams' });
  await registerQuestionRoutes(app, { prefix: '/api' });
  await registerAttemptRoutes(app, { prefix: '/api' });
  await registerReviewRoutes(app, { prefix: '/api' });
  await registerProctorRoutes(app, { prefix: '/api' });
  await registerUserRoutes(app, { prefix: '/api/users' });
  await registerAuditRoutes(app, { prefix: '/api/audit-logs' });
  await registerProctorSocket(app);
  app.addHook('onClose', async () => {
    await prisma.$disconnect();
    redis.disconnect();
  });

  return app;
}

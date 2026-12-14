import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { env } from './config/env.js';
import { connectRedis, getRedisClient, redis } from './db/redis.js';
import { prisma } from './db/prisma.js';
import { attachUser } from './middleware/auth.js';
import { validateCsrf } from './middleware/csrf.js';
import { errorHandler } from './middleware/errorHandler.js';
import { AppError } from './utils/errors.js';
import { registerAuthRoutes } from './routes/authRoutes.js';
import { registerProfileRoutes } from './routes/profileRoutes.js';
import { registerExamRoutes } from './exam/examRoutes.js';
import { registerGroupRoutes } from './routes/groupRoutes.js';
import { registerExamFolderRoutes } from './routes/examFolderRoutes.js';
import { registerQuestionRoutes } from './routes/questionRoutes.js';
import { registerAttemptRoutes } from './exam/attemptRoutes.js';
import { registerReviewRoutes } from './exam/reviewRoutes.js';
import { registerProctorRoutes } from './routes/proctorRoutes.js';
import { registerUserRoutes } from './routes/userRoutes.js';
import { registerAuditRoutes } from './routes/auditRoutes.js';
import { registerBrandingRoutes } from './routes/brandingRoutes.js';
import { registerHealthRoutes } from './routes/healthRoutes.js';
import { registerProctorSocket } from './websocket/proctorSocket.js';
import { registerWebhookRoutes } from './routes/webhookRoutes.js';

const require = createRequire(import.meta.url);
const Fastify = require('fastify');
const cookie = require('@fastify/cookie');
const cors = require('@fastify/cors');
const helmet = require('@fastify/helmet');
const rateLimit = require('@fastify/rate-limit');
const websocket = require('@fastify/websocket');

function assertJsonDepth(value, depth = 0) {
  if (!value || typeof value !== 'object') return;
  if (depth >= 32) throw new AppError(400, 'BAD_REQUEST', 'Request body is nested too deeply.');
  for (const key of Object.keys(value)) assertJsonDepth(value[key], depth + 1);
}

export async function buildApp() { console.log("DEBUG: buildApp started");
  const app = Fastify({
    logger: {
      level: env.nodeEnv === 'development' ? 'info' : 'warn',
      redact: [
        'req.headers.authorization', 'req.headers.cookie', 'req.headers["x-csrf-token"]',
        'req.headers["x-webhook-signature"]', 'req.cookies.*', 'req.body', 'res.headers["set-cookie"]'
      ]
    },
    bodyLimit: env.maxRequestBodyBytes,
    trustProxy: env.trustedProxies.length > 0 && env.trustedProxies,
    genReqId: () => crypto.randomUUID()
  });

  console.log("DEBUG: Connecting Redis..."); await connectRedis(app.log); console.log("DEBUG: Redis connected.");

  // Security headers with Helmet
  await app.register(helmet, {
    contentSecurityPolicy: env.nodeEnv === 'production' ? {
      reportOnly: env.cspMode === 'report-only',
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", 'https://fonts.googleapis.com', "'unsafe-inline'"],
        fontSrc: ["'self'", 'https://fonts.gstatic.com'],
        imgSrc: ["'self'", 'data:', 'blob:'],
        mediaSrc: ["'self'", 'data:', 'blob:'],
        frameSrc: ["'self'", 'https://drive.google.com'],
        connectSrc: ["'self'", ...env.frontendOrigins],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
        upgradeInsecureRequests: []
      }
    } : false,
    hsts: env.nodeEnv === 'production' ? { maxAge: 31536000, includeSubDomains: true, preload: true } : false,
    noSniff: true,
    xssFilter: true,
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    frameguard: { action: 'deny' },
    hidePoweredBy: true,
    ieNoOpen: true,
    dnsPrefetchControl: { allow: false },
    permittedCrossDomainPolicies: { permittedPolicies: 'none' }
  });

  // CORS with strict origin checking
  await app.register(cors, {
    origin(origin, callback) {
      if (!origin) return callback(null, false);
      if (env.frontendOrigins.includes(origin)) return callback(null, true);
      return callback(new Error('CORS origin not allowed'), false);
    },
    methods: ['GET', 'HEAD', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    credentials: true,
    exposedHeaders: ['X-Exam-Server-Time'],
    maxAge: 86400
  });

  // Signed cookies
  await app.register(cookie, { secret: env.sessionSecret });

  // Rate limiting
  const rateLimitOptions = {
    max: request => !request.auth?.user && request.method === 'GET'
      ? env.sharedIpRateLimitPerMinute : env.globalRateLimitPerMinute,
    timeWindow: '1 minute',
    hook: 'preHandler',
    keyGenerator: request => request.auth?.user ? `user:${request.auth.user.id}` : `ip:${request.ip}`
  };
  if (env.nodeEnv === 'production' && redis.status !== 'ready') {
    throw new Error('Redis must be ready before starting in production');
  }
  if (env.nodeEnv === 'production' && redis.status === 'ready') {
    rateLimitOptions.redis = await getRedisClient();
  }
  await app.register(rateLimit, rateLimitOptions);
  const checkIpFlood = app.createRateLimit({
    max: env.sharedIpRateLimitPerMinute,
    keyGenerator: request => `flood:${request.ip}`
  });
  app.addHook('onRequest', async (request, reply) => {
    if (!request.url.startsWith('/api/')) return;
    const limit = await checkIpFlood(request);
    if (!limit.isExceeded) return;
    reply.header('Retry-After', limit.ttlInSeconds);
    throw new AppError(429, 'RATE_LIMITED', 'Too many requests from this network.');
  });

  await app.register(websocket, { options: { maxPayload: env.maxProctorMetadataBytes } });

  // Security headers on every response
  app.addHook('onRequest', async (_request, reply) => {
    reply.header('Permissions-Policy', 'camera=(self), microphone=(), geolocation=(), payment=(), usb=(), serial=(), clipboard-read=(), clipboard-write=(self)');
    reply.header('Referrer-Policy', 'strict-origin-when-cross-origin');
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('X-Frame-Options', 'DENY');
    reply.header('Cross-Origin-Opener-Policy', 'same-origin');
    reply.header('Cross-Origin-Resource-Policy', 'same-origin');
    reply.header('Cross-Origin-Embedder-Policy', 'require-corp');
  });

  // No caching for API responses
  app.addHook('onSend', async (request, reply, payload) => {
    if (request.method === 'POST' && request.routeOptions.url === '/api/exams/:examId/start') {
      reply.header('X-Exam-Server-Time', String(Date.now()));
    }
    if (request.url.startsWith('/api/')) {
      reply.header('Cache-Control', 'no-store, no-cache, must-revalidate, private');
      reply.header('Pragma', 'no-cache');
      reply.header('Expires', '0');
    }
    return payload;
  });

  // Auth and CSRF hooks
  app.addHook('preValidation', async request => assertJsonDepth(request.body));
  app.addHook('preHandler', attachUser);
  app.addHook('preHandler', validateCsrf);
  app.setErrorHandler(errorHandler);

  // Register routes
  await registerHealthRoutes(app);
  await registerBrandingRoutes(app, { prefix: '/api/branding' });
  await registerAuthRoutes(app, { prefix: '/api/auth' });
  await registerProfileRoutes(app, { prefix: '/api/profile' });
  await registerGroupRoutes(app, { prefix: '/api/folder-access' });
  await registerExamFolderRoutes(app, { prefix: '/api/exam-folders' });
  await registerExamRoutes(app, { prefix: '/api/exams' });
  await registerQuestionRoutes(app, { prefix: '/api' });
  await registerAttemptRoutes(app, { prefix: '/api' });
  await registerReviewRoutes(app, { prefix: '/api' });
  await registerProctorRoutes(app, { prefix: '/api' });
  await registerUserRoutes(app, { prefix: '/api/users' });
  await registerAuditRoutes(app, { prefix: '/api/audit-logs' });
  await registerWebhookRoutes(app);
  await registerProctorSocket(app);

  // Cleanup on close
  app.addHook('onClose', async () => {
    await prisma.$disconnect();
    redis.disconnect();
  });

  return app;
}

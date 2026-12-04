import dotenv from 'dotenv';
dotenv.config();

const config = await import('./config/env.js');
console.log('Loading Fastify app modules...');
const appBuilder = await import('./app.js');
console.log('Fastify app modules loaded.');

const env = config.env;
const buildApp = appBuilder.buildApp;

try {
  console.log('Building Fastify app...');
  const app = await buildApp();
  console.log('App built successfully. Starting listener...');
  await app.listen({ host: env.host, port: env.port });
  console.log(`Bright Academy backend listening on http://${env.host}:${env.port}`);

  // Drain in-flight requests on deploy/restart instead of severing answer saves.
  let closing = false;
  const shutdown = signal => {
    if (closing) return;
    closing = true;
    console.log(`Received ${signal}; closing server...`);
    setTimeout(() => process.exit(1), 15_000).unref();
    app.close().then(() => process.exit(0), error => {
      console.error('Shutdown failed:', error);
      process.exit(1);
    });
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
} catch (err) {
  console.error('Failed to start server:', err);
  process.exit(1);
}

import dotenv from 'dotenv';
dotenv.config();

const config = await import('./config/env.js');
const appBuilder = await import('./app.js');

const env = config.env;
const buildApp = appBuilder.buildApp;

try {
  console.log('Building Fastify app...');
  const app = await buildApp();
  console.log('App built successfully. Starting listener...');
  await app.listen({ host: env.host, port: env.port });
  console.log(`Bright Academy backend listening on http://${env.host}:${env.port}`);
} catch (err) {
  console.error('Failed to start server:', err);
  process.exit(1);
}
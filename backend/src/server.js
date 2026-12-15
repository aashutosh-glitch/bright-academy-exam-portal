import dotenv from 'dotenv';
dotenv.config();

let app;
try {
  const { env } = await import('./config/env.js');
  const { buildApp } = await import('./app.js');
  app = await buildApp();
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
} catch (error) {
  console.error(`Failed to start server: ${error.message}`);
  await app?.close().catch(() => {});
  process.exit(1);
}

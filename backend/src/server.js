import 'dotenv/config';
import { env } from './config/env.js';
import { buildApp } from './app.js';

const app = await buildApp();

await app.listen({ host: env.host, port: env.port });
app.log.info(`Bright Academy backend listening on http://${env.host}:${env.port}`);

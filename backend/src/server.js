import { PrismaClient } from '@prisma/client';
import pino from 'pino';
import { readEnv } from './config/env.js';
import { createApp } from './app.js';

const env = readEnv(process.env);
const logger = pino({ level: env.LOG_LEVEL });
const prisma = new PrismaClient({ datasourceUrl: env.DATABASE_URL });
const app = createApp({ prisma, logger, corsOrigin: env.CORS_ORIGIN, jwtSecret: env.JWT_SECRET });
const server = app.listen(env.PORT, () => logger.info({ port: env.PORT }, 'API listening'));

function shutdown() {
  server.close(async () => {
    await prisma.$disconnect();
  });
}

process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);

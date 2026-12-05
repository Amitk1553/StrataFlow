import { randomUUID, randomBytes } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { ApiError, errorHandler } from './middleware/errors.js';
import { authRoutes } from './modules/auth/routes.js';
import { packageRoutes } from './modules/rfis/routes.js';

export function createApp({ prisma, logger, corsOrigin, jwtSecret = randomBytes(32).toString('hex') }) {
  const app = express();
  app.locals.logger = logger;
  app.use((req, res, next) => {
    const start = performance.now();
    req.id = randomUUID();
    res.set('X-Request-Id', req.id);
    res.on('finish', () => logger.info({
      requestId: req.id,
      method: req.method,
      route: req.route?.path,
      status: res.statusCode,
      durationMs: Math.round(performance.now() - start)
    }, 'Request completed'));
    next();
  });
  app.use(helmet());
  app.use(cors({ origin: corsOrigin ?? false }));
  app.use(express.json());
  app.use('/api/v1/auth', authRoutes(prisma, jwtSecret));
  app.use('/api/v1/packages', packageRoutes(prisma, jwtSecret));

  app.get('/api/v1/health', async (_req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      await prisma.$queryRaw`SELECT 1`;
    } catch {
      throw new ApiError(503, 'DATABASE_UNAVAILABLE', 'PostgreSQL is unavailable.');
    }
    res.json({ success: true, data: { status: 'ok', database: 'connected' } });
  });

  app.use((_req, _res, next) => next(new ApiError(404, 'NOT_FOUND', 'Route not found.')));
  app.use(errorHandler);
  return app;
}

import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { loginController } from './controller.js';
import { ApiError } from '../../middleware/errors.js';
import { authenticate } from '../../middleware/access.js';

export function authRoutes(prisma, secret) {
  const router = Router();
  const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, skipSuccessfulRequests: true,
    standardHeaders: 'draft-7', legacyHeaders: false,
    handler: (_req, _res, next) => next(new ApiError(429, 'LOGIN_LIMIT', 'Too many login attempts. Try again later.'))
  });
  router.post('/login', limiter, loginController(prisma, secret));
  router.get('/me', authenticate(prisma, secret), (req, res) => {
    const { id, email, role, organisationId } = req.user;
    res.json({ success: true, data: { id, email, role, organisationId } });
  });
  return router;
}

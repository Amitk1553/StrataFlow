import { Router } from 'express';
import { authenticate, requireMembership, requireRoles } from '../../middleware/access.js';
import { adminControllers } from './controller.js';
export function adminRoutes(prisma, secret) {
  const router = Router();
  router.use(authenticate(prisma, secret), requireRoles('ADMIN'));
  const c = adminControllers(prisma);
  router.get('/packages', c.packages);
  router.post('/packages', c.createPackage);
  router.put('/packages/:code/members', requireMembership(prisma), c.members);
  router.get('/layers', c.layers);
  router.put('/layers/order', c.order);
  router.get('/users', c.users);
  router.post('/users', c.createUser);
  router.patch('/users/:id', c.updateUser);
  router.get('/organisations', c.organisations);
  return router;
}

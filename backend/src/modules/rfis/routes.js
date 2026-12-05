import { Router } from 'express';
import { authenticate, requireMembership, requireRoles } from '../../middleware/access.js';
import { rfiControllers } from './controller.js';
import { identity } from '../auth/service.js';
import { addDashboardRoutes } from '../dashboard/routes.js';
import { listPackages } from '../admin/service.js';

export function packageRoutes(prisma, secret) {
  const router = Router();
  router.use(authenticate(prisma, secret));
  router.get('/', async (req, res) => res.json({ success: true, data: await listPackages(prisma, req.user) }));
  router.use('/:code', requireMembership(prisma));
  router.get('/:code/layers', async (_req, res) => res.json({ success: true,
    data: await prisma.layer.findMany({ orderBy: { position: 'asc' } }) }));
  const rfis = rfiControllers(prisma);
  router.get('/:code/rfis', rfis.list);
  router.get('/:code/rfis/:id', rfis.detail);
  router.get('/:code/rfis/:id/history', rfis.history);
  addDashboardRoutes(router, prisma);
  const contractor = requireRoles('CONTRACTOR');
  const engineer = requireRoles('ENGINEER');
  const revision = '/:code/rfis/:id/revisions/:revisionNo';
  router.post('/:code/rfis', contractor, rfis.create);
  router.patch(revision, contractor, rfis.edit);
  router.post(revision + '/submit', contractor, rfis.submit);
  router.post(revision + '/schedule', engineer, rfis.schedule);
  router.post(revision + '/inspect', engineer, rfis.inspect);
  router.post(revision + '/decision', engineer, rfis.decide);
  router.get('/:code/members', requireRoles('ADMIN', 'PROJECT_MANAGER'), async (req, res) => {
    const data = await prisma.user.findMany({ where: { memberships: { some: { packageId: req.pkg.id } } },
      select: identity, orderBy: { email: 'asc' } });
    res.json({ success: true, data });
  });
  return router;
}

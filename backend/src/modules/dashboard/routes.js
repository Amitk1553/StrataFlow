import express from 'express';
import { requireRoles } from '../../middleware/access.js';
import { reportController, planController } from './controller.js';

export function addDashboardRoutes(router, prisma) {
  const staff = requireRoles('PROJECT_MANAGER', 'ADMIN', 'ENGINEER');
  for (const report of ['progress', 'strip', 'planned-actual', 'stuck']) {
    router.get('/:code/' + report, staff, reportController(prisma, report));
  }
  router.put('/:code/plans', requireRoles('PROJECT_MANAGER'), express.text({ type: 'text/csv', limit: '1mb' }), planController(prisma));
}

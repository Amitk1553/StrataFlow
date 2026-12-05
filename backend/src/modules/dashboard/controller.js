import { dashboard, replacePlan } from './service.js';
import { readPlanCsv } from './validation.js';

export function reportController(prisma, report) {
  return async (req, res) => res.json({ success: true, data: await dashboard(prisma, req.pkg, report, req.app.locals.clock()) });
}
export function planController(prisma) {
  return async (req, res) => res.json({ success: true, data: await replacePlan(prisma, req.pkg, req.user, readPlanCsv(req.body)) });
}

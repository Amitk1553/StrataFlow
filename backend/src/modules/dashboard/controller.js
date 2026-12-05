import { dashboard, replacePlan } from './service.js';
import { readPlanCsv } from './validation.js';
import { asOfTime, weeklyReport, weeklyPdf, stripPng } from './exports.js';

export function reportController(prisma, report) {
  return async (req, res) => {
    const now = req.app.locals.clock();
    const cutoff = report === 'progress' ? asOfTime(req.query.asOf, now) : now;
    res.json({ success: true, data: await dashboard(prisma, req.pkg, report, cutoff) });
  };
}
export function weeklyController(prisma) {
  return async (req, res) => {
    const report = await weeklyReport(prisma, req.pkg, req.query.weekOf, req.app.locals.clock());
    res.attachment(req.pkg.code + '-' + report.start + '.pdf').send(await weeklyPdf(report));
  };
}
export function pngController(prisma) {
  return async (req, res) => {
    const layers = await dashboard(prisma, req.pkg, 'strip', req.app.locals.clock());
    res.attachment(req.pkg.code + '-strip.png').send(await stripPng(req.pkg, layers));
  };
}
export function planController(prisma) {
  return async (req, res) => res.json({ success: true, data: await replacePlan(prisma, req.pkg, req.user, readPlanCsv(req.body)) });
}

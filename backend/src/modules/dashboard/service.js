import { plannedActual, stripPieces, stuckRanges } from '../../domain/dashboard.js';
import { unionLength } from '../../domain/ranges.js';
import { ApiError } from '../../middleware/errors.js';

export function dashboard(prisma, pkg, report, now) {
  return prisma.$transaction(async tx => {
    const layers = await tx.layer.findMany({ orderBy: { position: 'asc' } });
    const segments = await tx.segment.findMany({ where: { packageId: pkg.id, state: { not: 'DRAFT' } },
      select: { startM: true, endM: true, state: true, approvedAt: true, layerId: true, revision: { select: { rfiId: true } } } });
    const groups = new Map(layers.map(layer => [layer.id, []]));
    for (const { revision, ...row } of segments) groups.get(row.layerId).push({ ...row, rfiId: revision.rfiId });
    const plans = report === 'planned-actual' ? await tx.monthlyPlan.findMany({ where: { packageId: pkg.id } }) : [];
    const rows = layers.map((layer, i) => {
      const work = groups.get(layer.id);
      const summary = { layerId: layer.id, layer: layer.name };
      switch (report) {
        case 'progress': return { ...summary, kmDone: unionLength(work.filter(s => s.state === 'APPROVED' && s.approvedAt <= now)) / 1000 };
        case 'strip': return { ...summary, pieces: stripPieces(pkg.lengthM, work) };
        case 'planned-actual': return { ...summary, ...plannedActual(plans.filter(p => p.layerId === layer.id), work, now) };
        case 'stuck': {
          const next = layers[i + 1];
          return next ? stuckRanges(work, groups.get(next.id), now).map(range => ({ ...summary, nextLayer: next.name, ...range })) : [];
        }
      }
    });
    if (report !== 'stuck') return rows;
    const revisions = await tx.rfiRevision.findMany({ where: { packageId: pkg.id,
      status: { in: ['SUBMITTED', 'SCHEDULED'] }, inspectedAt: null, submittedAt: { lt: new Date(+now - 48 * 3600000) } },
      select: { rfiId: true, revisionNo: true, status: true, submittedAt: true, rfi: { select: { number: true } } },
      orderBy: [{ submittedAt: 'asc' }, { id: 'asc' }] });
    return { stretches: rows.flat(), waiting: revisions.map(({ rfi, ...row }) => ({ ...row, number: rfi.number })) };
  }, { isolationLevel: 'RepeatableRead' });
}

export function replacePlan(prisma, pkg, actor, rows) {
  return prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM "Package" WHERE id = ${pkg.id} FOR UPDATE`;
    const layers = await tx.layer.findMany();
    const byName = new Map(layers.map(layer => [layer.name, layer.id]));
    const data = rows.map(row => {
      const layerId = byName.get(row.layer);
      if (!layerId) throw new ApiError(400, 'INVALID_LAYER', 'Unknown layer: ' + row.layer);
      return { packageId: pkg.id, month: new Date(row.month + '-01T00:00:00Z'), layerId, plannedKm: row.km };
    });
    const months = [...new Set(rows.map(row => row.month))].sort();
    const where = { packageId: pkg.id, month: { in: months.map(m => new Date(m + '-01T00:00:00Z')) } };
    const previous = await tx.monthlyPlan.findMany({ where });
    await tx.monthlyPlan.deleteMany({ where });
    await tx.monthlyPlan.createMany({ data });
    await tx.auditLog.create({ data: { actorId: actor.id, entity: 'monthlyPlan', entityId: String(pkg.id), action: 'REPLACE_MONTHS',
      oldValue: JSON.parse(JSON.stringify(previous)), newValue: JSON.parse(JSON.stringify(data)) } });
    return { months, rows: data.length };
  });
}

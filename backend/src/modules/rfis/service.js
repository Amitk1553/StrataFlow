import { ApiError } from '../../middleware/errors.js';

export function scope(user, packageId) {
  return { packageId, package: { members: { some: { userId: user.id } } },
    ...(user.role === 'CONTRACTOR' && { organisationId: user.organisationId }) };
}

export function listRfis(prisma, user, packageId) {
  return prisma.rfi.findMany({ where: scope(user, packageId), orderBy: { number: 'asc' },
    include: { revisions: { select: { revisionNo: true, status: true }, orderBy: { revisionNo: 'desc' } } } });
}

export async function getRfi(prisma, user, packageId, id) {
  const row = await prisma.rfi.findFirst({ where: { ...scope(user, packageId), id },
    include: { revisions: { include: { segments: { orderBy: { startM: 'asc' } } }, orderBy: { revisionNo: 'asc' } } } });
  if (!row) throw new ApiError(404, 'NOT_FOUND', 'RFI not found.');
  return row;
}

export function rfiHistory(prisma, user, packageId, id) {
  return prisma.$transaction(async tx => {
    const rfi = await getRfi(tx, user, packageId, id);
    const events = await tx.auditLog.findMany({ where: { OR: [
      { entity: 'rfi', entityId: String(id) },
      { entity: 'rfiRevision', entityId: { in: rfi.revisions.map(row => String(row.id)) } },
      ...rfi.revisions.map(row => ({ entity: 'segment', newValue: { path: ['revisionId'], equals: row.id } }))
    ] }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
    return { number: rfi.number, revisions: rfi.revisions, events };
  }, { isolationLevel: 'RepeatableRead' });
}

import { ApiError } from '../../middleware/errors.js';
import { findGaps } from '../../domain/ranges.js';
import { curingRanges } from '../../domain/curing.js';
import { validatePartialApproval } from '../../domain/approval.js';
import { formatChainage } from '../../domain/chainage.js';
import { transitionStatus } from '../../domain/state-machine.js';
import { allocateNumber } from './number.js';
import { getRfi, scope } from './service.js';

const segments = { orderBy: { startM: 'asc' } };
const transitions = { SUBMIT: 'SUBMITTED', SCHEDULE: 'SCHEDULED', INSPECT: 'INSPECTED' };

function stateConflict(revision, message) {
  return new ApiError(409, 'REVISION_CONFLICT', message, { status: revision.status, version: revision.version });
}

async function audit(tx, user, number, action, before, after) {
  // Include segment changes in the same before/after record as the revision.
  const snapshot = rev => JSON.parse(JSON.stringify({ number, ...rev }));
  await tx.auditLog.create({ data: {
    actorId: user.id, entity: 'rfiRevision', entityId: String(after.id), action,
    ...(before && { oldValue: snapshot(before) }), newValue: snapshot(after)
  } });
}

async function insertDraftSegments(tx, revision) {
  const { id: revisionId, packageId, layerId, requestedRanges } = revision;
  await tx.segment.createMany({ data: requestedRanges.map(range => ({
    revisionId, packageId, layerId, ...range, state: 'DRAFT'
  })) });
}

export function createDraft(prisma, user, pkg, input) {
  return prisma.$transaction(async tx => {
    const layer = await tx.layer.findUnique({ where: { id: input.layerId } });
    if (!layer) throw new ApiError(404, 'NOT_FOUND', 'Layer not found.');
    const number = await allocateNumber(tx, pkg, layer, user.id);
    const rfi = await tx.rfi.create({ data: { number, packageId: pkg.id, layerId: layer.id, organisationId: user.organisationId } });
    const revision = await tx.rfiRevision.create({ data: {
      rfiId: rfi.id, packageId: pkg.id, layerId: layer.id, description: input.description, requestedRanges: input.requestedRanges
    } });
    await insertDraftSegments(tx, revision);
    const result = await getRfi(tx, user, pkg.id, rfi.id);
    await tx.auditLog.create({ data: { actorId: user.id, entity: 'rfi', entityId: String(rfi.id), action: 'CREATE', newValue: rfi } });
    await audit(tx, user, number, 'CREATE', null, result.revisions[0]);
    return result;
  });
}

function stretch({ startM, endM }) {
  return formatChainage(startM) + ' to ' + formatChainage(endM);
}

async function checkSubmission(tx, revision, now) {
  const { packageId, layerId, requestedRanges } = revision;
  await tx.$executeRaw`LOCK TABLE "Layer" IN SHARE MODE`;
  // Serialize service checks for this package/layer. The exclusion constraint
  // independently protects active segments for every database writer.
  await tx.$queryRaw`SELECT "lastNo" FROM "RfiCounter"
    WHERE "packageId" = ${packageId} AND "layerId" = ${layerId} FOR UPDATE`;
  const layer = await tx.layer.findUniqueOrThrow({ where: { id: layerId } });
  const bounds = { startM: { lt: requestedRanges.reduce((max, r) => Math.max(max, r.endM), 0) },
    endM: { gt: requestedRanges.reduce((min, r) => Math.min(min, r.startM), 20000) } };
  if (layer.position > 1) {
    const lower = await tx.layer.findUniqueOrThrow({ where: { position: layer.position - 1 }, include: { curingRule: true } });
    const coverage = await tx.segment.findMany({ where: { packageId, layerId: lower.id, state: 'APPROVED', ...bounds },
      select: { startM: true, endM: true, approvedAt: true } });
    const missing = findGaps(requestedRanges, coverage);
    const curing = curingRanges(requestedRanges, coverage, lower.curingRule?.waitingHours ?? 0, now);
    if (missing.length || curing.length) {
      const messages = [];
      const details = { layer: lower.name, missingRanges: missing };
      if (missing.length) messages.push(lower.name + ' not approved on ' + missing.map(stretch).join(', '));
      if (curing.length) {
        details.curingRanges = curing;
        for (const piece of curing) messages.push(lower.name + ' curing on ' + stretch(piece) + ' until ' + piece.eligibleAt);
      }
      throw new ApiError(422, missing.length ? 'LAYER_NOT_APPROVED' : 'CURING_INCOMPLETE', messages.join('. '), details);
    }
  }
  const active = await tx.segment.findMany({ where: { packageId, layerId, revisionId: { not: revision.id },
    state: { in: ['APPROVED', 'PENDING'] }, ...bounds },
    select: { startM: true, endM: true, revision: { select: { rfi: { select: { number: true } } } } },
    orderBy: { startM: 'asc' } });
  for (const other of active) {
    for (const range of requestedRanges) {
      const overlap = { startM: Math.max(range.startM, other.startM), endM: Math.min(range.endM, other.endM) };
      if (overlap.startM < overlap.endM) {
        const number = other.revision.rfi.number;
        throw new ApiError(409, 'RFI_OVERLAP', 'Overlap with ' + number + ' on ' + stretch(overlap), { number, range: overlap });
      }
    }
  }
}

function revisionChanges(before, user, action, input, now) {
  if (action === 'EDIT') {
    if (before.status !== 'DRAFT') throw stateConflict(before, 'Only draft revisions can be edited.');
    return { description: input.description, requestedRanges: input.requestedRanges };
  }
  let status;
  try {
    status = transitionStatus(before.status, transitions[action], user.role);
  } catch (error) {
    throw stateConflict(before, error.message);
  }
  if (action === 'SUBMIT') return { status, submittedAt: now };
  if (action === 'SCHEDULE') {
    const scheduledAt = input.scheduledAt ? new Date(input.scheduledAt) : now;
    if (scheduledAt < before.submittedAt) throw new ApiError(422, 'INVALID_SCHEDULE', 'Schedule must be on or after submission.');
    return { status, scheduledAt };
  }
  if (now < before.scheduledAt) throw new ApiError(422, 'INSPECTION_TOO_EARLY', 'The scheduled inspection time has not arrived.');
  return { status, inspectedAt: now };
}

async function updateVersion(tx, id, status, expectedVersion, changes) {
  const updated = await tx.rfiRevision.updateMany({ where: { id, status, version: expectedVersion },
    data: { ...changes, version: { increment: 1 } } });
  if (!updated.count) {
    const current = await tx.rfiRevision.findUniqueOrThrow({ where: { id } });
    throw stateConflict(current, 'Revision changed during this request. Reload its current state.');
  }
}

async function decide(tx, user, pkg, before, input, decidedAt) {
  if (before.status !== 'INSPECTED') throw stateConflict(before, 'Only an inspected revision can receive a decision.');
  let decision;
  try {
    decision = validatePartialApproval(before.requestedRanges, input.approvedRanges, input.reason);
  } catch (error) {
    throw new ApiError(422, 'INVALID_DECISION', error.message);
  }
  const status = transitionStatus(before.status, decision.status, user.role);
  await updateVersion(tx, before.id, 'INSPECTED', input.expectedVersion, {
    status, decidedAt, decisionReason: decision.decisionReason
  });

  const { rfiId, packageId, layerId, revisionNo } = before;
  const segment = { revisionId: before.id, packageId, layerId };
  await tx.segment.deleteMany({ where: { revisionId: before.id, state: 'PENDING' } });
  await tx.segment.createMany({ data: [
    ...decision.approvedRanges.map(range => ({ ...segment, ...range, state: 'APPROVED', approvedAt: decidedAt })),
    ...decision.rejectedRanges.map(range => ({ ...segment, ...range, state: 'REJECTED' }))
  ] });
  if (decision.rejectedRanges.length) {
    const draft = await tx.rfiRevision.create({ data: { rfiId, packageId, layerId, revisionNo: revisionNo + 1,
      description: before.description, requestedRanges: decision.rejectedRanges } });
    await insertDraftSegments(tx, draft);
  }
  const result = await getRfi(tx, user, pkg.id, rfiId);
  await audit(tx, user, result.number, 'DECIDE', before, result.revisions.find(row => row.id === before.id));
  if (decision.rejectedRanges.length) {
    await audit(tx, user, result.number, 'CREATE', null, result.revisions.find(row => row.revisionNo === revisionNo + 1));
  }
  return result;
}

export function changeRevision(prisma, user, pkg, rfiId, revisionNo, action, input, now) {
  return prisma.$transaction(async tx => {
    const before = await tx.rfiRevision.findFirst({ where: { rfiId, revisionNo, rfi: scope(user, pkg.id) },
      include: { segments } });
    if (!before) throw new ApiError(404, 'NOT_FOUND', 'RFI revision not found.');
    if (before.version !== input.expectedVersion) throw stateConflict(before, 'Revision has changed. Reload its current version.');
    if (action === 'DECIDE') return decide(tx, user, pkg, before, input, now);
    const changes = revisionChanges(before, user, action, input, now);
    if (action === 'SUBMIT') await checkSubmission(tx, before, now);
    await updateVersion(tx, before.id, before.status, input.expectedVersion, changes);
    if (action === 'EDIT' && changes.requestedRanges) {
      await tx.segment.deleteMany({ where: { revisionId: before.id, state: 'DRAFT' } });
      await insertDraftSegments(tx, { ...before, requestedRanges: changes.requestedRanges });
    }
    if (action === 'SUBMIT') {
      await tx.segment.updateMany({ where: { revisionId: before.id, state: 'DRAFT' }, data: { state: 'PENDING' } });
    }
    const result = await getRfi(tx, user, pkg.id, rfiId);
    await audit(tx, user, result.number, action, before, result.revisions.find(row => row.id === before.id));
    return result;
  });
}

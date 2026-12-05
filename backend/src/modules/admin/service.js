import bcrypt from 'bcrypt';
import { identity } from '../auth/service.js';
import { ApiError } from '../../middleware/errors.js';
import { findGaps } from '../../domain/ranges.js';

function write(prisma, operation) {
  return prisma.$transaction(operation, { isolationLevel: 'Serializable' }).catch(error => {
    if (error.code === 'P2002') throw new ApiError(409, 'DUPLICATE', 'The email, package code or layer position already exists.');
    if (error.code === 'P2034') throw new ApiError(409, 'CONCURRENT_CHANGE', 'Another update committed. Reload and retry.');
    if (error.code === 'P2003') throw new ApiError(400, 'INVALID_REFERENCE', 'Unknown user or organisation.');
    if (error.code === 'P2025') throw new ApiError(404, 'NOT_FOUND', 'Record not found.');
    throw error;
  });
}

function audit(tx, actorId, entity, entityId, action, before, after) {
  return tx.auditLog.create({ data: { actorId, entity, entityId: String(entityId), action,
    ...(before && { oldValue: before }), newValue: after } });
}

export function listPackages(prisma, user) {
  return prisma.package.findMany({ where: { members: { some: { userId: user.id } } }, orderBy: { code: 'asc' } });
}

export function createPackage(prisma, actor, input) {
  return write(prisma, async tx => {
    const memberIds = [...new Set([actor.id, ...input.memberIds])];
    const pkg = await tx.package.create({ data: { code: input.code, members: { create: memberIds.map(userId => ({ userId })) } } });
    await audit(tx, actor.id, 'package', pkg.id, 'CREATE', null, { ...pkg, memberIds });
    return { ...pkg, memberIds };
  });
}

export function setMembers(prisma, actor, pkg, memberIds) {
  return write(prisma, async tx => {
    const where = { packageId: pkg.id };
    const old = await tx.packageMember.findMany({ where, orderBy: { userId: 'asc' } });
    if (!old.some(row => row.userId === actor.id)) throw new ApiError(404, 'NOT_FOUND', 'Package not found.');
    await tx.packageMember.deleteMany({ where });
    await tx.packageMember.createMany({ data: memberIds.map(userId => ({ packageId: pkg.id, userId })) });
    await audit(tx, actor.id, 'package', pkg.id, 'SET_MEMBERS', { memberIds: old.map(row => row.userId) }, { memberIds });
    return { memberIds };
  });
}

export function orderLayers(prisma, actor, layerIds) {
  return write(prisma, async tx => {
    await tx.$executeRaw`LOCK TABLE "Layer" IN SHARE ROW EXCLUSIVE MODE`;
    const before = await tx.layer.findMany({ orderBy: { position: 'asc' } });
    const layers = layerIds.map(id => before.find(layer => layer.id === id));
    if (layers.some(layer => !layer) || layers[0].name !== 'Embankment' || layers.at(-1).name !== 'BC') {
      throw new ApiError(422, 'INVALID_ORDER', 'Supply all six layers with Embankment first and BC last.');
    }
    const active = await tx.segment.findMany({ where: { state: { in: ['PENDING','APPROVED'] } },
      select: { layerId: true, packageId: true, startM: true, endM: true, state: true } });
    for (const [i, upper] of layers.entries()) {
      if (!i || before[upper.position - 2]?.id === layers[i - 1].id) continue;
      const lower = layers[i - 1];
      const upperWork = active.filter(s => s.layerId === upper.id);
      for (const packageId of new Set(upperWork.map(s => s.packageId))) {
        const coverage = active.filter(s => s.layerId === lower.id && s.packageId === packageId && s.state === 'APPROVED');
        const missingRanges = findGaps(upperWork.filter(s => s.packageId === packageId), coverage);
        if (missingRanges.length) throw new ApiError(422, 'INVALID_ORDER', 'Existing work requires approved coverage from ' + lower.name,
          { packageId, layer: upper.name, missingRanges });
      }
    }
    await tx.$executeRaw`SET CONSTRAINTS "Layer_position_key" DEFERRED`;
    for (const [index, layer] of layers.entries()) {
      if (layer.position === index + 1) continue;
      const updated = await tx.layer.update({ where: { id: layer.id }, data: { position: index + 1 } });
      await audit(tx, actor.id, 'layer', layer.id, 'REORDER', layer, updated);
    }
    return tx.layer.findMany({ orderBy: { position: 'asc' } });
  });
}

export async function saveUser(prisma, actor, input, id) {
  const { password, ...data } = input;
  if (password !== undefined) data.passwordHash = await bcrypt.hash(password, 12);
  return write(prisma, async tx => {
    const old = id ? await tx.user.findUniqueOrThrow({ where: { id }, select: identity }) : null;
    const final = { ...old, ...data };
    if (final.role === 'CONTRACTOR' && !final.organisationId) throw new ApiError(422, 'ORGANISATION_REQUIRED', 'Contractors need an organisation.');
    const row = id ? await tx.user.update({ where: { id }, data: { ...data, sessionVersion: { increment: 1 } }, select: identity })
      : await tx.user.create({ data, select: identity });
    await audit(tx, actor.id, 'user', row.id, id ? 'UPDATE' : 'CREATE', old, { ...row, passwordSet: password !== undefined });
    return row;
  });
}

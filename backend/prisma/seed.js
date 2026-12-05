import bcrypt from 'bcrypt';
import { PrismaClient } from '@prisma/client';
import { pathToFileURL } from 'node:url';
import { allocateNumber } from '../src/modules/rfis/number.js';

const layers = ['Embankment', 'Subgrade', 'GSB', 'WMM', 'DBM', 'BC'];
const steps = ['DRAFT', 'SUBMITTED', 'SCHEDULED', 'INSPECTED'];
const range = (startM, endM) => ({ startM, endM });

export async function seedDemo(prisma, password) {
  if (!password || Buffer.byteLength(password) > 72) throw new Error('Set DEMO_PASSWORD (1–72 bytes).');
  const passwordHash = await bcrypt.hash(password, 12);
  return prisma.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(490401)`;
    if (await tx.auditLog.findFirst({ where: { entity: 'DemoSeed', entityId: 'v1' } })) return;
    const admin = await tx.user.create({ data: { email: 'admin@demo.test', role: 'ADMIN', passwordHash } });
    async function audit(entity, row, actorId = admin.id, entityId = String(row.id)) {
      const { passwordHash: omitted, ...publicRow } = row;
      await tx.auditLog.create({ data: { actorId, entity, entityId, action: 'CREATE',
        newValue: JSON.parse(JSON.stringify(publicRow)) } });
    }
    async function create(model, data, actorId) {
      const row = await tx[model].create({ data });
      await audit(model, row, actorId);
      return row;
    }
    await audit('user', admin);
    const alpha = await create('organisation', { name: 'Alpha Roads' });
    const beta = await create('organisation', { name: 'Beta Roads' });
    const users = [admin];
    for (const [name, role, organisationId] of [
      ['alpha', 'CONTRACTOR', alpha.id], ['beta', 'CONTRACTOR', beta.id],
      ['engineer1', 'ENGINEER'], ['engineer2', 'ENGINEER'], ['manager', 'PROJECT_MANAGER']
    ]) users.push(await create('user', { email: name + '@demo.test', role, organisationId, passwordHash }));
    const packages = [];
    for (const code of ['PKG-1', 'PKG-2']) {
      const pkg = await create('package', { code });
      packages.push(pkg);
      for (const user of users) {
        if (code === 'PKG-1' && user.organisationId === beta.id) continue;
        const member = await tx.packageMember.create({ data: { userId: user.id, packageId: pkg.id } });
        await audit('packageMember', member, admin.id, pkg.id + '/' + user.id);
      }
    }
    const ordered = [];
    for (const name of layers) ordered.push(await create('layer', { name, position: ordered.length + 1 }));
    for (const [name, waitingHours] of [['GSB', 24], ['DBM', 72]]) {
      const lowerLayerId = ordered.find(layer => layer.name === name).id;
      const rule = await tx.curingRule.create({ data: { lowerLayerId, waitingHours } });
      await audit('curingRule', rule, admin.id, String(lowerLayerId));
    }
    const now = Date.now();
    async function fixture(pkg, layer, owner, status, ranges, daysAgo, approved = []) {
      const contractor = users.find(user => user.organisationId === owner.id);
      const engineer = users.find(user => user.role === 'ENGINEER');
      const number = await allocateNumber(tx, pkg, layer, contractor.id);
      const rfi = await create('rfi', { number, packageId: pkg.id, layerId: layer.id, organisationId: owner.id }, contractor.id);
      const version = steps.includes(status) ? steps.indexOf(status) : 4;
      const at = step => version >= step ? new Date(now - daysAgo * 86400000 + step * 60000) : null;
      const rejected = status === 'REJECTED' ? ranges : [];
      const segments = [];
      if (status === 'PARTLY_APPROVED') {
        // The partial fixture has an approved prefix and one rejected suffix.
        rejected.push(range(approved[0].endM, ranges[0].endM));
      }
      const base = { rfiId: rfi.id, packageId: pkg.id, layerId: layer.id };
      const revision = await create('rfiRevision', { ...base, revisionNo: 0, status, version,
        description: 'Demo inspection for ' + number, requestedRanges: ranges,
        submittedAt: at(1), scheduledAt: at(2), inspectedAt: at(3), decidedAt: at(4),
        decisionReason: rejected.length ? 'Rework required after inspection.' : null
      }, version >= 2 ? engineer.id : contractor.id);
      for (const piece of status === 'APPROVED' ? ranges : approved) segments.push({ ...piece, state: 'APPROVED', approvedAt: at(4) });
      for (const piece of rejected) segments.push({ ...piece, state: 'REJECTED' });
      if (version < 4) for (const piece of ranges) segments.push({ ...piece, state: version ? 'PENDING' : 'DRAFT' });
      const scope = { packageId: pkg.id, layerId: layer.id };
      for (const segment of segments) await create('segment', { ...scope, revisionId: revision.id, ...segment },
        version >= 2 ? engineer.id : contractor.id);
      if (rejected.length) {
        const draft = await create('rfiRevision', { ...base, revisionNo: 1,
          description: 'Correct rejected work', requestedRanges: rejected }, engineer.id);
        for (const piece of rejected) await create('segment', { ...scope, revisionId: draft.id, ...piece, state: 'DRAFT' }, engineer.id);
      }
    }
    const [one, two] = packages;
    await fixture(one, ordered[0], alpha, 'APPROVED', [range(10000, 11000)], 65);
    await fixture(one, ordered[1], alpha, 'APPROVED', [range(10000, 11000)], 60);
    for (const piece of [range(10000, 10500), range(10700, 11000)]) {
      await fixture(one, ordered[2], alpha, 'APPROVED', [piece], 50);
    }
    await fixture(two, ordered[0], alpha, 'APPROVED', [range(0, 4000)], 60);
    await fixture(two, ordered[1], alpha, 'PARTLY_APPROVED', [range(0, 1000)], 15, [range(0, 600)]);
    await fixture(two, ordered[1], beta, 'REJECTED', [range(1000, 1400)], 10);
    await fixture(two, ordered[1], beta, 'SUBMITTED', [range(1400, 1800)], 4);
    await fixture(two, ordered[1], alpha, 'SCHEDULED', [range(1800, 2100)], 1);
    await fixture(two, ordered[1], beta, 'INSPECTED', [range(2100, 2600)], 1);
    const today = new Date(now);
    for (const offset of [-1, 0]) {
      const month = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + offset, 1));
      for (const layer of ordered) await create('monthlyPlan', { packageId: two.id, layerId: layer.id,
        month, plannedKm: 2 }, users.find(user => user.role === 'PROJECT_MANAGER').id);
    }
    await audit('DemoSeed', { id: 'v1' });
  }, { timeout: 30000 });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const prisma = new PrismaClient();
  try {
    await seedDemo(prisma, process.env.DEMO_PASSWORD);
  } finally {
    await prisma.$disconnect();
  }
}

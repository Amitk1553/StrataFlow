import { afterAll, beforeAll, expect, it } from 'vitest';
import { testClient } from '../test-client.js';
import { seedDemo } from '../../prisma/seed.js';

const prisma = testClient();
let segment;
beforeAll(async () => {
  segment = await prisma.segment.findFirstOrThrow({ where: {
    revision: { rfi: { package: { code: 'PKG-1' }, layer: { name: 'GSB' } } }, startM: 10000
  } });
});
afterAll(() => prisma.$disconnect());

function insert(tx, start, end, state, layerId = segment.layerId) {
  return tx.$executeRaw`INSERT INTO "Segment"
    ("revisionId","packageId","layerId","startM","endM",state,"approvedAt")
    VALUES (${segment.revisionId},${segment.packageId},${layerId},${start},${end},
      ${state}::"SegmentState", CASE WHEN ${state} = 'APPROVED' THEN now() END)`;
}
async function rejectsSql(code, operation) {
  await expect(prisma.$transaction(operation)).rejects.toMatchObject({ code: 'P2010', meta: { code } });
}

it.each(['PENDING', 'APPROVED'])('rejects an overlapping %s segment', async state => {
  await rejectsSql('23P01', tx => insert(tx, 10400, 10600, state));
});
it.each([[-1, 500], [1200, 1200], [400, 200], [19000, 20001]])('rejects invalid metre bounds %s to %s', async (a, b) => {
  await rejectsSql('23514', tx => insert(tx, a, b, 'DRAFT'));
});
it('rejects segment scope inconsistent with its parent revision', async () => {
  await rejectsSql('23503', tx => insert(tx, 10, 20, 'DRAFT', segment.layerId + 1));
});
it('allows only one of two concurrent active inserts', async () => {
  const data = { revisionId: segment.revisionId, packageId: segment.packageId, layerId: segment.layerId,
    startM: 10530, endM: 10540, state: 'PENDING' };
  const results = await Promise.allSettled([prisma.segment.create({ data }), prisma.segment.create({ data })]);
  const winners = results.filter(result => result.status === 'fulfilled');
  try {
    expect(winners).toHaveLength(1);
    const loser = results.find(result => result.status === 'rejected');
    expect(loser.reason.message).toContain('segment_no_active_overlap');
  } finally {
    await prisma.segment.deleteMany({ where: { id: { in: winners.map(result => result.value.id) } } });
  }
});
it('permits touching active ranges and overlapping draft or rejected pieces', async () => {
  const rollback = new Error('rollback fixture');
  await expect(prisma.$transaction(async tx => {
    await insert(tx, 10500, 10700, 'PENDING');
    await insert(tx, 10000, 10100, 'DRAFT');
    await insert(tx, 10000, 10100, 'REJECTED');
    throw rollback;
  })).rejects.toBe(rollback);
});
it('rejects an invalid requested range and a duplicate revision number', async () => {
  await rejectsSql('23514', tx => tx.$executeRaw`UPDATE "RfiRevision" SET "requestedRanges" = '[{"startM":5,"endM":3}]'::jsonb WHERE id = ${segment.revisionId}`);
  await rejectsSql('23505', tx => tx.$executeRaw`INSERT INTO "RfiRevision"
    ("rfiId","packageId","layerId","requestedRanges",description) SELECT "rfiId","packageId","layerId","requestedRanges",description
    FROM "RfiRevision" WHERE id = ${segment.revisionId}`);
});
it('rejects changes and deletions of audit records', async () => {
  const { id } = await prisma.auditLog.findFirstOrThrow();
  await rejectsSql('55000', tx => tx.$executeRaw`UPDATE "AuditLog" SET action = 'modified' WHERE id = ${id}`);
  await rejectsSql('55000', tx => tx.$executeRaw`DELETE FROM "AuditLog" WHERE id = ${id}`);
});
it('preserves demo data on reseed and keeps the PKG-1 gap and PKG-2 revision', async () => {
  const seedLogs = { where: { actor: { role: 'ADMIN' } } };
  const before = await prisma.auditLog.count(seedLogs);
  await seedDemo(prisma, 'Fixture-login-42');
  expect(await prisma.auditLog.count(seedLogs)).toBe(before);
  const demo = await prisma.segment.findMany({ where: { revision: { rfi: { package: { code: 'PKG-1' } } } },
    include: { revision: { include: { rfi: { include: { layer: true } } } } }, orderBy: { startM: 'asc' } });
  expect(demo.map(s => [s.revision.rfi.layer.name, s.startM, s.endM, s.state]).sort()).toEqual([
    ['Embankment',10000,11000,'APPROVED'], ['Subgrade',10000,11000,'APPROVED'],
    ['GSB',10000,10500,'APPROVED'], ['GSB',10700,11000,'APPROVED']
  ].sort());
  const partial = await prisma.rfiRevision.findFirstOrThrow({ where: { status: 'PARTLY_APPROVED' } });
  const next = await prisma.rfiRevision.findUniqueOrThrow({ where: { rfiId_revisionNo: { rfiId: partial.rfiId, revisionNo: 1 } } });
  expect(next.status).toBe('DRAFT');
  expect(next.requestedRanges).toEqual([{ startM: 600, endM: 1000 }]);
});

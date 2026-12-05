import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import request from 'supertest';
import pino from 'pino';
import { testClient, migrateTestSchema } from '../test-client.js';
import { seedDemo } from '../../prisma/seed.js';
import { createApp } from '../../src/app.js';
import { unionLength } from '../../src/domain/ranges.js';

// Exercise the real PKG-1 seed while other suites read their own clean PKG-1.
const schema = 'panel_' + randomUUID().replaceAll('-', '');
const prisma = testClient(schema);
const admin = testClient();
const app = createApp({ prisma, logger: pino({ level: 'silent' }) });
const base = '/api/v1/packages/PKG-1/rfis';
const tokens = {};
const layers = {};
const range = (startM, endM) => ({ startM, endM });
let packageId;
let createdSchema = false;

beforeAll(async () => {
  await admin.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
  createdSchema = true;
  migrateTestSchema(schema);
  await seedDemo(prisma, 'Fixture-login-42');
  for (const name of ['alpha', 'engineer1', 'engineer2']) {
    const { body } = await request(app).post('/api/v1/auth/login')
      .send({ email: name + '@demo.test', password: 'Fixture-login-42' }).expect(200);
    tokens[name] = 'Bearer ' + body.data.token;
  }
  for (const layer of await prisma.layer.findMany()) layers[layer.name] = layer.id;
  packageId = (await prisma.package.findUniqueOrThrow({ where: { code: 'PKG-1' } })).id;
}, 30000);

afterAll(async () => {
  await prisma.$disconnect();
  try {
    if (createdSchema) await admin.$executeRawUnsafe(`DROP SCHEMA "${schema}" CASCADE`);
  } finally {
    await admin.$disconnect();
  }
});

async function draft(layer, ranges) {
  const { body } = await request(app).post(base).set('Authorization', tokens.alpha).send({
    layerId: layers[layer], requestedRanges: ranges, description: 'Panel inspection'
  }).expect(201);
  return body.data;
}

function act(rfi, action, expectedVersion, name, data = {}, revisionNo = 0) {
  return request(app).post(`${base}/${rfi.id}/revisions/${revisionNo}/${action}`)
    .set('Authorization', tokens[name]).send({ expectedVersion, ...data });
}

async function inspect(rfi, revisionNo = 0, version = 0) {
  await act(rfi, 'submit', version, 'alpha', {}, revisionNo).expect(200);
  await act(rfi, 'schedule', version + 1, 'engineer1', {}, revisionNo).expect(200);
  const { body } = await act(rfi, 'inspect', version + 2, 'engineer1', {}, revisionNo).expect(200);
  return body.data;
}

async function progressKm(layer) {
  const approved = await prisma.segment.findMany({ where: { packageId, layerId: layers[layer], state: 'APPROVED' } });
  return unionLength(approved) / 1000;
}

function revisionLogs(id) {
  return prisma.auditLog.findMany({ where: { entity: 'rfiRevision', entityId: String(id) }, orderBy: { id: 'asc' } });
}

it('runs the full PKG-1 panel scenario and counts concurrent approvals once', async () => {
  expect(await progressKm('WMM')).toBe(0);
  const blocked = await draft('WMM', [range(10000, 11000)]);
  const failure = await act(blocked, 'submit', 0, 'alpha').expect(422);
  expect(failure.body.error.message).toContain('GSB not approved on 10+500 to 10+700');
  expect(failure.body.error.details.missingRanges).toEqual([range(10500, 10700)]);

  const first = await inspect(await draft('WMM', [range(10000, 10500)]));
  const { body } = await act(first, 'decision', 3, 'engineer1', {
    approvedRanges: [range(10000, 10300)], reason: 'Recompact the last 200 m.'
  }).expect(200);
  expect(body.data.number).toBe(first.number);
  const [original, rework] = body.data.revisions;
  expect(original).toMatchObject({ status: 'PARTLY_APPROVED', version: 4, decisionReason: 'Recompact the last 200 m.',
    segments: [
      { ...range(10000, 10300), state: 'APPROVED', approvedAt: original.decidedAt },
      { ...range(10300, 10500), state: 'REJECTED', approvedAt: null }
    ] });
  expect(original.decidedAt).toEqual(expect.any(String));
  expect(rework).toMatchObject({ rfiId: first.id, revisionNo: 1, version: 0, status: 'DRAFT',
    requestedRanges: [range(10300, 10500)], segments: [{ ...range(10300, 10500), state: 'DRAFT' }] });
  expect(await progressKm('WMM')).toBe(0.3);

  const second = await inspect(await draft('WMM', [range(10700, 10900)]));
  const attempts = await Promise.all(['engineer1', 'engineer2'].map(name =>
    act(second, 'decision', 3, name, { approvedRanges: [range(10700, 10900)] })));
  expect(attempts.map(res => res.status).sort()).toEqual([200, 409]);
  expect(attempts.find(res => res.status === 409).body.error).toMatchObject({
    code: 'REVISION_CONFLICT', details: { status: 'APPROVED', version: 4 }
  });
  const winner = attempts.find(res => res.status === 200).body.data;
  expect(winner.revisions).toHaveLength(1);
  expect(winner.revisions[0].segments).toMatchObject([{ ...range(10700, 10900), state: 'APPROVED' }]);
  const decisions = (await revisionLogs(second.revisions[0].id)).filter(log => log.action === 'DECIDE');
  expect(decisions).toHaveLength(1);
  expect(decisions[0].oldValue.status).toBe('INSPECTED');
  expect(decisions[0].newValue.status).toBe('APPROVED');
  expect(await progressKm('WMM')).toBe(0.5);

  // Re-run the lower-layer check when the contractor edits and resubmits R1.
  const edit = () => request(app).patch(`${base}/${first.id}/revisions/1`).set('Authorization', tokens.alpha);
  await edit().send({ expectedVersion: 0, requestedRanges: [range(10300, 10700)] }).expect(200);
  await act(first, 'submit', 1, 'alpha', {}, 1).expect(422);
  await edit().send({ expectedVersion: 1, requestedRanges: rework.requestedRanges }).expect(200);
  const resubmitted = await act(first, 'submit', 2, 'alpha', {}, 1).expect(200);
  expect(resubmitted.body.data.revisions[0]).toEqual(original);
  expect(resubmitted.body.data.revisions[1]).toMatchObject({ revisionNo: 1, status: 'SUBMITTED', version: 3 });
});

it('carries every rejected piece through full rejection, resubmission and partial rejection on R1', async () => {
  const ranges = [range(1000, 1200), range(1300, 1600)];
  const rfi = await inspect(await draft('Embankment', ranges));
  await act(rfi, 'decision', 3, 'alpha', { approvedRanges: [] }).expect(403);
  await act(rfi, 'decision', 3, 'engineer1', { approvedRanges: [], status: 'APPROVED' }).expect(400);
  const stale = await act(rfi, 'decision', 2, 'engineer1', { approvedRanges: ranges }).expect(409);
  expect(stale.body.error.details).toEqual({ status: 'INSPECTED', version: 3 });
  for (const invalid of [
    { approvedRanges: [], reason: '  ' },
    { approvedRanges: [range(1150, 1350)], reason: 'Outside request' },
    { approvedRanges: [range(1000, 1110), range(1100, 1190)], reason: 'Overlap' }
  ]) await act(rfi, 'decision', 3, 'engineer1', invalid).expect(422);

  const rejected = await act(rfi, 'decision', 3, 'engineer1', { approvedRanges: [], reason: 'Failed inspection' }).expect(200);
  const [original, rework] = rejected.body.data.revisions;
  expect(original).toMatchObject({ status: 'REJECTED', version: 4, segments: ranges.map(r => ({ ...r, state: 'REJECTED' })) });
  expect(rework).toMatchObject({ revisionNo: 1, status: 'DRAFT', requestedRanges: ranges });
  const inspected = await inspect(rfi, 1);
  const partial = await act(inspected, 'decision', 3, 'engineer2', {
    approvedRanges: [range(1050, 1150), range(1400, 1500)], reason: 'Rework the ends'
  }, 1).expect(200);
  const gaps = [range(1000, 1050), range(1150, 1200), range(1300, 1400), range(1500, 1600)];
  expect(partial.body.data.number).toBe(rfi.number);
  expect(partial.body.data.revisions[0]).toEqual(original);
  expect(partial.body.data.revisions[2]).toMatchObject({ revisionNo: 2, status: 'DRAFT', version: 0,
    requestedRanges: gaps, segments: gaps.map(r => ({ ...r, state: 'DRAFT' })) });
});

it('rolls back a partial decision when PostgreSQL refuses the last audit insert, then accepts a retry', async () => {
  const before = await inspect(await draft('Embankment', [range(4000, 4400)]));
  const id = before.revisions[0].id;
  const oldLogs = await revisionLogs(id);
  const logCount = await prisma.auditLog.count();
  const decide = () => act(before, 'decision', 3, 'engineer1', { approvedRanges: [range(4000, 4100)], reason: 'Rework' });
  // Existing audit rows remain valid. Only the new draft audit fails on this request.
  await prisma.$executeRaw`ALTER TABLE "AuditLog" ADD CONSTRAINT panel_fail_draft_audit
    CHECK (action <> 'CREATE' OR "newValue"->>'revisionNo' IS DISTINCT FROM '1') NOT VALID`;
  try {
    await decide().expect(500);
    const detail = await request(app).get(base + '/' + before.id).set('Authorization', tokens.alpha).expect(200);
    expect(detail.body.data).toEqual(before);
    expect(await revisionLogs(id)).toEqual(oldLogs);
    expect(await prisma.auditLog.count()).toBe(logCount);
  } finally {
    await prisma.$executeRaw`ALTER TABLE "AuditLog" DROP CONSTRAINT panel_fail_draft_audit`;
  }
  const retried = await decide().expect(200);
  expect(retried.body.data.revisions.map(row => row.status)).toEqual(['PARTLY_APPROVED', 'DRAFT']);
});

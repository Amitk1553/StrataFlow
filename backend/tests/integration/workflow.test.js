import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import request from 'supertest';
import pino from 'pino';
import { createApp } from '../../src/app.js';
import { testClient } from '../test-client.js';

const prisma = testClient();
const app = createApp({ prisma, logger: pino({ level: 'silent' }) });
const code = 'B4-' + randomUUID();
const base = '/api/v1/packages/' + code + '/rfis';
const tokens = {};
const users = {};
const layers = {};
const range = (startM, endM) => ({ startM, endM });
let pkg;

beforeAll(async () => {
  for (const name of ['alpha', 'beta', 'engineer1', 'engineer2']) {
    const email = name + '@demo.test';
    const login = await request(app).post('/api/v1/auth/login').send({ email, password: 'Fixture-login-42' }).expect(200);
    tokens[name] = 'Bearer ' + login.body.data.token;
    users[name] = await prisma.user.findUniqueOrThrow({ where: { email } });
  }
  pkg = await prisma.package.create({ data: { code,
    members: { create: Object.values(users).map(user => ({ userId: user.id })) } } });
  for (const row of await prisma.layer.findMany()) layers[row.name] = row.id;
  // Copy the panel's lower-layer coverage into a private package for this test run.
  const seeds = await prisma.rfi.findMany({ where: { package: { code: 'PKG-1' } },
    include: { revisions: { include: { segments: true } } } });
  for (const seed of seeds) {
    const rfi = await prisma.rfi.create({ data: { number: seed.number.replace('PKG-1', code + '-fixture'),
      organisationId: seed.organisationId, layerId: seed.layerId, packageId: pkg.id } });
    const original = seed.revisions[0];
    const { id, segments, ...data } = original;
    const revision = await prisma.rfiRevision.create({ data: { ...data, rfiId: rfi.id, packageId: pkg.id } });
    await prisma.segment.createMany({ data: segments.map(({ id, ...segment }) => ({
      ...segment, packageId: pkg.id, revisionId: revision.id
    })) });
  }
});

afterAll(async () => {
  try {
    if (pkg) {
      const where = { packageId: pkg.id };
      await prisma.$transaction([prisma.segment.deleteMany({ where }), prisma.rfiRevision.deleteMany({ where }),
        prisma.rfi.deleteMany({ where }), prisma.rfiCounter.deleteMany({ where }), prisma.packageMember.deleteMany({ where }),
        prisma.package.delete({ where: { id: pkg.id } })]);
    }
  } finally {
    await prisma.$disconnect();
  }
});

function create(layer, requestedRanges, name = 'alpha', extra = {}) {
  return request(app).post(base).set('Authorization', tokens[name])
    .send({ layerId: layers[layer], description: 'Road inspection', requestedRanges, ...extra });
}
function change(rfi, action, expectedVersion, name, body = {}, revisionNo = 0) {
  const url = base + '/' + rfi.id + '/revisions/' + revisionNo;
  const req = action === 'edit' ? request(app).patch(url) : request(app).post(url + '/' + action);
  return req.set('Authorization', tokens[name]).send({ expectedVersion, ...body });
}
function history(id) {
  return prisma.auditLog.findMany({ where: { entity: 'rfiRevision', entityId: String(id) }, orderBy: { id: 'asc' } });
}

it('lists and reads a draft, reports every lower-layer gap, then edits, submits, schedules and inspects', async () => {
  const rfi = (await create('WMM', [range(9900, 11100)]).expect(201)).body.data;
  expect(rfi.number).toBe(code + '/WMM/0001');
  const allocation = await prisma.auditLog.findFirstOrThrow({ where: { entity: 'rfiCounter', entityId: pkg.id + '/' + layers.WMM } });
  expect(allocation).toMatchObject({ actorId: users.alpha.id, action: 'CREATE', oldValue: null, newValue: { lastNo: 1 } });
  const draft = rfi.revisions[0];
  expect(draft).toMatchObject({ revisionNo: 0, version: 0, status: 'DRAFT' });
  const detail = await request(app).get(base + '/' + rfi.id).set('Authorization', tokens.alpha).expect(200);
  expect(detail.body.data).toEqual(rfi);
  const list = await request(app).get(base).set('Authorization', tokens.alpha).expect(200);
  expect(list.body.data.map(row => row.number)).toContain(rfi.number);
  const failed = await change(rfi, 'submit', 0, 'alpha').expect(422);
  expect(failed.body.error.details).toEqual({ layer: 'GSB', missingRanges: [
    range(9900, 10000), range(10500, 10700), range(11000, 11100)
  ] });
  expect(failed.body.error.message).toContain('10+500 to 10+700');
  expect(await history(draft.id)).toHaveLength(1);
  const edited = await change(rfi, 'edit', 0, 'alpha', {
    requestedRanges: [range(10000, 10500)], description: 'West stretch'
  }).expect(200);
  expect(edited.body.data.revisions[0].segments).toMatchObject([{ startM: 10000, endM: 10500, state: 'DRAFT' }]);
  const stale = await change(rfi, 'submit', 0, 'alpha').expect(409);
  expect(stale.body.error.details).toEqual({ status: 'DRAFT', version: 1 });
  const submitted = (await change(rfi, 'submit', 1, 'alpha').expect(200)).body.data.revisions[0];
  expect(submitted).toMatchObject({ version: 2, status: 'SUBMITTED', submittedAt: expect.any(String), segments: [{ state: 'PENDING' }] });
  await change(rfi, 'edit', 2, 'alpha', { description: 'too late' }).expect(409);
  await change(rfi, 'inspect', 2, 'engineer1').expect(409);
  await change(rfi, 'schedule', 2, 'engineer1', { scheduledAt: '2000-01-01T00:00:00Z' }).expect(422);
  const scheduled = await Promise.all(['engineer1', 'engineer2'].map(name => change(rfi, 'schedule', 2, name)));
  expect(scheduled.map(res => res.status).sort()).toEqual([200, 409]);
  const inspections = await Promise.all(['engineer1', 'engineer2'].map(name => change(rfi, 'inspect', 3, name)));
  expect(inspections.map(res => res.status).sort()).toEqual([200, 409]);
  const winningIndex = inspections.findIndex(res => res.status === 200);
  const inspected = inspections[winningIndex].body.data;
  expect(inspected.number).toBe(rfi.number);
  expect(inspected.revisions[0]).toMatchObject({ status: 'INSPECTED', version: 4, inspectedAt: expect.any(String),
    scheduledAt: expect.any(String), segments: [{ state: 'PENDING' }] });
  const logs = await history(draft.id);
  expect(logs.map(log => log.action)).toEqual(['CREATE', 'EDIT', 'SUBMIT', 'SCHEDULE', 'INSPECT']);
  expect(logs[0].oldValue).toBeNull();
  for (let i = 1; i < logs.length; i++) expect(logs[i].oldValue).toEqual(logs[i - 1].newValue);
  expect(logs[2].actorId).toBe(users.alpha.id);
  expect(logs[4].actorId).toBe([users.engineer1.id, users.engineer2.id][winningIndex]);
});

it('accepts only one simultaneous overlapping submission and identifies the winning RFI and intersection', async () => {
  const owners = ['alpha', 'beta'];
  const created = await Promise.all(owners.map((name, i) => create('Embankment', [range(i * 50, 100 + i * 50)], name).expect(201)));
  const rfis = created.map(res => res.body.data);
  expect(rfis.map(rfi => rfi.number).sort()).toEqual([code + '/Embankment/0001', code + '/Embankment/0002']);
  const results = await Promise.all(rfis.map((rfi, i) => change(rfi, 'submit', 0, owners[i])));
  expect(results.map(res => res.status).sort()).toEqual([200, 409]);
  const win = results.findIndex(res => res.status === 200);
  const loser = rfis[1 - win];
  expect(results[1 - win].body.error).toMatchObject({ code: 'RFI_OVERLAP',
    details: { number: rfis[win].number, range: range(50, 100) } });
  const detail = await request(app).get(base + '/' + loser.id).set('Authorization', tokens[owners[1 - win]]).expect(200);
  expect(detail.body.data.revisions[0]).toMatchObject({ status: 'DRAFT', version: 0, submittedAt: null, segments: [{ state: 'DRAFT' }] });
  expect(await history(loser.revisions[0].id)).toHaveLength(1);
  expect(await prisma.segment.count({ where: { packageId: pkg.id, layerId: layers.Embankment, state: 'PENDING' } })).toBe(1);
  const end = rfis[win].revisions[0].requestedRanges[0].endM;
  const touching = (await create('Embankment', [range(end, end + 10)]).expect(201)).body.data;
  await change(touching, 'submit', 0, 'alpha').expect(200);
});

it('checks approved conflicts and excludes pending lower-layer work from coverage', async () => {
  const conflict = (await create('Embankment', [range(10000, 10200)]).expect(201)).body.data;
  const res = await change(conflict, 'submit', 0, 'alpha').expect(409);
  expect(res.body.error.details.range).toEqual(range(10000, 10200));
  const lower = (await create('Embankment', [range(3000, 3500)]).expect(201)).body.data;
  await change(lower, 'submit', 0, 'alpha').expect(200);
  const upper = (await create('Subgrade', [range(3000, 3500)]).expect(201)).body.data;
  await change(upper, 'submit', 0, 'alpha').expect(422);
});

it('rejects invalid inputs, wrong roles, nonmembers and another organisation’s writes', async () => {
  await create('WMM', [range(0, 1)], 'engineer1').expect(403);
  await create('WMM', [range(0, 2), range(1, 3)]).expect(400);
  await create('WMM', [range(-1, 3)]).expect(400);
  await create('WMM', [range(0, 2)], 'alpha', { organisationId: users.beta.organisationId }).expect(400);
  await request(app).post('/api/v1/packages/PKG-1/rfis').set('Authorization', tokens.beta).send({}).expect(404);
  const rfi = (await create('Embankment', [range(5000, 5100)]).expect(201)).body.data;
  await change(rfi, 'edit', 0, 'beta', { description: 'Hidden' }).expect(404);
  await change(rfi, 'submit', 0, 'beta').expect(404);
  await change(rfi, 'schedule', 0, 'alpha').expect(403);
  await change(rfi, 'inspect', 0, 'alpha').expect(403);
  await change(rfi, 'submit', 0, 'alpha', {}, 1).expect(404);
  await change(rfi, 'submit', 0, 'alpha').expect(200);
  await change(rfi, 'schedule', 1, 'engineer1', { scheduledAt: new Date(Date.now() + 86400000).toISOString() }).expect(200);
  await change(rfi, 'inspect', 2, 'engineer1').expect(422);
});

import { randomUUID } from 'node:crypto';
import pino from 'pino';
import request from 'supertest';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { testClient } from '../test-client.js';

const prisma = testClient();
let now;
const app = createApp({ prisma, logger: pino({ level: 'silent' }), clock: () => new Date(now) });
const code = 'curing-' + randomUUID();
const base = '/api/v1/packages/' + code + '/rfis';
const auth = {};
const layers = {};
const hour = 3600000;
const range = (startM, endM) => ({ startM, endM });
let pkg;

beforeAll(async () => {
  const members = [];
  for (const name of ['alpha','engineer1']) {
    const email = name + '@demo.test';
    const login = await request(app).post('/api/v1/auth/login').send({ email, password: 'Fixture-login-42' }).expect(200);
    auth[name] = 'Bearer ' + login.body.data.token;
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    members.push({ userId: user.id });
  }
  pkg = await prisma.package.create({ data: { code, members: { create: members } } });
  for (const layer of await prisma.layer.findMany()) layers[layer.name] = layer.id;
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

async function draft(layer, requestedRanges) {
  const { body } = await request(app).post(base).set('Authorization', auth.alpha).send({
    layerId: layers[layer], description: 'Curing check', requestedRanges
  }).expect(201);
  return body.data.id;
}
function act(id, action, expectedVersion, data = {}) {
  return request(app).post(base + '/' + id + '/revisions/0/' + action)
    .set('Authorization', action === 'submit' ? auth.alpha : auth.engineer1).send({ expectedVersion, ...data });
}
async function approve(layer, ranges) {
  const id = await draft(layer, ranges);
  await act(id, 'submit', 0).expect(200);
  await act(id, 'schedule', 1).expect(200);
  await act(id, 'inspect', 2).expect(200);
  const result = await act(id, 'decision', 3, { approvedRanges: ranges }).expect(200);
  expect(result.body.data.revisions[0].decidedAt).toBe(new Date(now).toISOString());
}

it.each([
  { lower: 'GSB', upper: 'WMM', hours: 24, start: 0 },
  { lower: 'DBM', upper: 'BC', hours: 72, start: 1000 }
])('enforces the $lower wait one millisecond before, exactly at and after eligibility', async ({ lower, upper, hours, start }) => {
  now = Date.UTC(2027, 0, 1);
  const all = [range(start, start + 100)];
  for (const layer of ['Embankment','Subgrade','GSB','WMM','DBM']) {
    if (layer === 'WMM') now += 24 * hour;
    await approve(layer, all);
    if (layer === lower) break;
  }
  const eligible = now + hours * hour;
  const first = range(start, start + 50);
  const id = await draft(upper, [first]);
  now = eligible - 1;
  const failure = await act(id, 'submit', 0).expect(422);
  expect(failure.body.error).toMatchObject({ code: 'CURING_INCOMPLETE', details: { layer: lower,
    curingRanges: [{ ...first, eligibleAt: new Date(eligible).toISOString() }] } });
  now = eligible;
  const accepted = await act(id, 'submit', 0).expect(200);
  expect(accepted.body.data.revisions[0].submittedAt).toBe(new Date(eligible).toISOString());
  now = eligible + 1;
  await act(await draft(upper, [range(start + 50, start + 100)]), 'submit', 0).expect(200);
});

it('reports clipped waiting stretches separately from unapproved gaps for mixed approval times', async () => {
  const start = Date.UTC(2027, 1, 1);
  now = start;
  for (const layer of ['Embankment','Subgrade']) await approve(layer, [range(2000,2400)]);
  await approve('GSB', [range(2000,2100)]);
  now += 12 * hour;
  await approve('GSB', [range(2100,2200)]);
  now += 6 * hour;
  await approve('GSB', [range(2200,2300)]);
  now = start + 24 * hour;
  const id = await draft('WMM', [range(2050,2150), range(2175,2350)]);
  const failure = await act(id, 'submit', 0).expect(422);
  const firstDeadline = new Date(start + 36 * hour).toISOString();
  expect(failure.body.error.details).toEqual({ layer: 'GSB', missingRanges: [range(2300,2350)], curingRanges: [
    { ...range(2100,2150), eligibleAt: firstDeadline }, { ...range(2175,2200), eligibleAt: firstDeadline },
    { ...range(2200,2300), eligibleAt: new Date(start + 42 * hour).toISOString() }
  ] });
  await act(await draft('WMM', [range(2050,2100)]), 'submit', 0).expect(200);
});

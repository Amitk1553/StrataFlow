import { afterAll, beforeAll, expect, it } from 'vitest';
import request from 'supertest';
import { testClient } from '../test-client.js';
import pino from 'pino';
import { createApp } from '../../src/app.js';

const prisma = testClient();
const app = createApp({ prisma, logger: pino({ level: 'silent' }) });
const path = '/api/v1/packages/PKG-2/rfis';
const login = (name, password = 'Fixture-login-42') =>
  request(app).post('/api/v1/auth/login').send({ email: name + '@demo.test', password });
const headers = {};
beforeAll(async () => {
  for (const name of ['alpha', 'beta', 'engineer1', 'manager', 'admin']) {
    const { body } = await login(name).expect(200);
    headers[name] = { Authorization: 'Bearer ' + body.data.token };
  }
});
afterAll(() => prisma.$disconnect());

it('scopes lists and details by organisation within a shared package', async () => {
  const all = (await request(app).get(path).set(headers.engineer1).expect(200)).body.data;
  for (const name of ['alpha', 'beta']) {
    const user = await prisma.user.findUniqueOrThrow({ where: { email: name + '@demo.test' } });
    const own = all.filter(row => row.organisationId === user.organisationId);
    const other = all.find(row => row.organisationId !== user.organisationId);
    expect(own.length).toBeGreaterThan(0);
    const list = await request(app).get(path).query({ organisationId: other.organisationId, role: 'ADMIN' }).set(headers[name]).expect(200);
    expect(list.body.data.map(row => row.id)).toEqual(own.map(row => row.id));
    const ownDetail = await request(app).get(path + '/' + own[0].id).set(headers[name]).expect(200);
    expect(ownDetail.body.data.revisions[0].segments.length).toBeGreaterThan(0);
    const hidden = await request(app).get(path + '/' + other.id).set(headers[name]).expect(404);
    const missing = await request(app).get(path + '/2147483647').set(headers[name]).expect(404);
    expect(hidden.body).toEqual(missing.body);
  }
});

it('requires a valid login, package membership and a permitted role', async () => {
  await request(app).get(path).expect(401);
  await request(app).get(path).set('Authorization', 'Bearer invalid').expect(401);
  await request(app).get('/api/v1/packages/PKG-1/rfis').set(headers.beta).expect(404);
  for (const name of ['alpha', 'engineer1']) {
    await request(app).get('/api/v1/packages/PKG-2/members').set(headers[name]).expect(403);
  }
  for (const name of ['manager', 'admin']) {
    const { body } = await request(app).get('/api/v1/packages/PKG-2/members').set(headers[name]).expect(200);
    expect(body.data).toHaveLength(6);
    expect(body.data[0]).not.toHaveProperty('passwordHash');
  }
});

it('registers an isolated contractor and signs in with the same credentials', async () => {
  const register = data => request(app).post('/api/v1/auth/register').send(data);
  const input = { email: 'Independent@demo.test', password: 'My-field-password' };
  await register({...input,role:'ADMIN'}).expect(400);
  await register({...input,organisationId:1}).expect(400);
  await register({...input,password:'short'}).expect(400);
  const before = await prisma.organisation.count();
  const results = await Promise.all([register(input),register({...input,email:input.email.toLowerCase()})]);
  expect(results.map(r => r.status).sort()).toEqual([201,409]);
  expect(await prisma.organisation.count()).toBe(before+1);
  const user = results.find(r => r.status === 201).body.data;
  expect(user).toMatchObject({email:'independent@demo.test',role:'CONTRACTOR'});
  expect(user).not.toHaveProperty('passwordHash');
  const signed = await login('independent',input.password).expect(200);
  const auth = {Authorization:'Bearer '+signed.body.data.token};
  expect((await request(app).get('/api/v1/auth/me').set(auth).expect(200)).body.data).toEqual(user);
  expect((await request(app).get('/api/v1/packages').set(auth).expect(200)).body.data).toEqual([]);
  await request(app).get(path).set(auth).expect(404);
});

it('rejects extra identity fields, incorrect passwords and repeated failed logins', async () => {
  await request(app).post('/api/v1/auth/login').send({
    email: 'alpha@demo.test', password: 'Fixture-login-42', role: 'ADMIN'
  }).expect(400);
  const unknown = await login('unknown').expect(401);
  const wrong = await login('alpha', 'wrong').expect(401);
  expect(wrong.body).toEqual(unknown.body);
  for (let i = 0; i < 7; i++) await login('alpha', 'wrong').expect(401);
  await login('alpha', 'wrong').expect(429);
});

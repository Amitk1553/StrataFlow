import { afterAll, expect, it } from 'vitest';
import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import pino from 'pino';
import { createApp } from '../../src/app.js';

const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl || new URL(testUrl).pathname !== '/strataflow_test') {
  throw new Error('Set TEST_DATABASE_URL to a separate database named strataflow_test.');
}
const prisma = new PrismaClient({ datasourceUrl: testUrl });
const logger = pino({ level: 'silent' });
const app = createApp({ prisma, logger });
afterAll(() => prisma.$disconnect());

it('reports a working PostgreSQL connection', async () => {
  const [db] = await prisma.$queryRaw`SELECT current_database() AS name`;
  expect(db.name).toBe('strataflow_test');
  const res = await request(app).get('/api/v1/health').expect(200);
  expect(res.body).toEqual({ success: true, data: { status: 'ok', database: 'connected' } });
  expect(res.headers['x-request-id']).toBeTruthy();
});

it('reports 503 when PostgreSQL cannot be reached', async () => {
  const unavailable = new PrismaClient({ datasourceUrl: 'postgres://localhost:1/strataflow_test?connect_timeout=1' });
  try {
    const res = await request(createApp({ prisma: unavailable, logger })).get('/api/v1/health').expect(503);
    expect(res.body.error.code).toBe('DATABASE_UNAVAILABLE');
  } finally {
    await unavailable.$disconnect();
  }
});

it('returns a structured error for an unknown route', async () => {
  const res = await request(app).get('/missing').expect(404);
  expect(res.body).toEqual({ success: false, error: { code: 'NOT_FOUND', message: 'Route not found.', details: null } });
});

it('returns a safe error for malformed JSON', async () => {
  const res = await request(app).post('/missing').type('json').send('{').expect(400);
  expect(res.body.error.code).toBe('INVALID_JSON');
});

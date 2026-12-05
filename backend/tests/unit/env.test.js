import { expect, it } from 'vitest';
import { readEnv } from '../../src/config/env.js';

const DATABASE_URL = 'postgresql://localhost/strataflow';

it('uses the default port and converts a configured port to a number', () => {
  expect(readEnv({ DATABASE_URL }).PORT).toBe(3000);
  expect(readEnv({ DATABASE_URL, PORT: '4100' }).PORT).toBe(4100);
});

it.each([
  [{}, 'DATABASE_URL'],
  [{ DATABASE_URL: 'broken' }, 'DATABASE_URL'],
  [{ DATABASE_URL: 'https://localhost/db' }, 'DATABASE_URL'],
  [{ DATABASE_URL: 'postgres://localhost' }, 'DATABASE_URL'],
  [{ DATABASE_URL, PORT: '65536' }, 'PORT'],
  [{ DATABASE_URL, LOG_LEVEL: 'loud' }, 'LOG_LEVEL']
])('rejects invalid settings', (source, field) => {
  expect(() => readEnv(source)).toThrow(field);
});

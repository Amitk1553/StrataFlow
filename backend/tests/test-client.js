import { PrismaClient } from '@prisma/client';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl || new URL(testUrl).pathname !== '/strataflow_test' || new URL(testUrl).search) {
  throw new Error('Provide a dedicated strataflow_test database URL without query overrides.');
}
function schemaUrl(schema) {
  const url = new URL(testUrl);
  if (schema) url.searchParams.set('schema', schema);
  return url.toString();
}
export function testClient(schema) {
  return new PrismaClient({ datasourceUrl: schemaUrl(schema) });
}
export function migrateTestSchema(schema) {
  const cli = fileURLToPath(new URL('../node_modules/prisma/build/index.js', import.meta.url));
  execFileSync(process.execPath, [cli, 'migrate', 'deploy'], {
    stdio: 'inherit', env: { ...process.env, DATABASE_URL: schemaUrl(schema) }
  });
}

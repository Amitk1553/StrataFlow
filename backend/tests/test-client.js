import { PrismaClient } from '@prisma/client';

export const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl || new URL(testUrl).pathname !== '/strataflow_test' || new URL(testUrl).search) {
  throw new Error('Provide a dedicated strataflow_test database URL without query overrides.');
}
export function testClient() {
  return new PrismaClient({ datasourceUrl: testUrl });
}

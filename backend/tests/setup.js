import { migrateTestSchema, testClient } from './test-client.js';
import { seedDemo } from '../prisma/seed.js';

async function setup() {
  const prisma = testClient();
  try {
    const [db] = await prisma.$queryRaw`SELECT current_database() AS name`;
    if (db.name !== 'strataflow_test') throw new Error('Unexpected test database.');
    migrateTestSchema();
    await seedDemo(prisma, 'Fixture-login-42');
  } finally {
    await prisma.$disconnect();
  }
}
await setup();

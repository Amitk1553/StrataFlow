import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { testClient, testUrl } from './test-client.js';
import { seedDemo } from '../prisma/seed.js';

async function setup() {
  const prisma = testClient();
  try {
    const [db] = await prisma.$queryRaw`SELECT current_database() AS name`;
    if (db.name !== 'strataflow_test') throw new Error('Unexpected test database.');
    const cli = fileURLToPath(new URL('../node_modules/prisma/build/index.js', import.meta.url));
    execFileSync(process.execPath, [cli, 'migrate', 'deploy'], {
      stdio: 'inherit', env: { ...process.env, DATABASE_URL: testUrl }
    });
    await seedDemo(prisma, 'Fixture-login-42');
  } finally {
    await prisma.$disconnect();
  }
}
await setup();

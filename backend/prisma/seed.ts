import { PrismaClient } from '@prisma/client';
import { runSeed } from './seed-logic';

const prisma = new PrismaClient();

async function main(): Promise<void> {
  const creds = await runSeed(prisma, process.env);
  console.log(`Seed completed for ${creds.adminEmail} and ${creds.userEmail}`);
}

main()
  .catch((error) => {
    console.error('Seed failed:', error instanceof Error ? error.message : String(error));
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

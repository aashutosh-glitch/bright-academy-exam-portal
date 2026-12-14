import 'dotenv/config';
import { prisma } from '../src/db/prisma.js';
import { encryptTotpSecret } from '../src/utils/totpStorage.js';

let migrated = 0;
try {
  while (true) {
    const users = await prisma.user.findMany({
      where: { mfaSecret: { not: null }, NOT: { mfaSecret: { startsWith: 'v1:' } } },
      select: { id: true, mfaSecret: true }, take: 100
    });
    if (!users.length) break;
    for (const { id, mfaSecret } of users) {
      const result = await prisma.user.updateMany({
        where: { id, mfaSecret }, data: { mfaSecret: encryptTotpSecret(mfaSecret) }
      });
      migrated += result.count;
    }
  }
  console.log(`Encrypted ${migrated} existing TOTP seeds.`);
} catch (error) {
  console.error(`Could not encrypt legacy TOTP seeds (${error.code || 'ENCRYPTION_FAILED'}).`);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}

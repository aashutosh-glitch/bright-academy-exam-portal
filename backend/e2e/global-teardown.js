import { readFile, rm } from 'node:fs/promises';
import { PrismaClient } from '@prisma/client';
import { stateFile, removeSeed } from './global-setup.js';

export default async function globalTeardown() {
  let state;
  try {
    state = JSON.parse(await readFile(stateFile, 'utf8'));
  } catch {
    return;
  }

  const prisma = new PrismaClient();
  try {
    await removeSeed(prisma, { examId: state.exam.id, userIds: Object.values(state.accounts).map(user => user.id) });
  } finally {
    await prisma.$disconnect();
    await rm(stateFile, { force: true });
  }
}

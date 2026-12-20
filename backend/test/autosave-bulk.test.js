import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';

process.env.SESSION_SECRET ||= 'test-only-configuration-for-fixture';
process.env.GMAIL_USER ||= 'fixture@gmail.com';
process.env.GMAIL_APP_PASSWORD ||= 'fixture';
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required for autosave-bulk.test.js');

const { buildApp } = await import('../src/app.js');
const { prisma } = await import('../src/db/prisma.js');
const { hashPassword } = await import('../src/utils/security.js');
const { createSession } = await import('../src/services/sessionService.js');
const { csrfTokenForSession } = await import('../src/middleware/csrf.js');

const runId = `bulk_${Date.now()}`;
let app;
const created = { users: [], exams: [], groups: [], folders: [] };

async function user(role) {
  const row = await prisma.user.create({
    data: {
      email: `${runId}.${role.toLowerCase()}${created.users.length}@gmail.com`,
      name: `Bulk ${role}`,
      role,
      status: 'ACTIVE',
      passwordHash: await hashPassword('Bulk-Fixture-Password42'),
      ...(role === 'STUDENT' ? { studentProfile: { create: { className: 'Bulk', section: 'A' } } } : {})
    }
  });
  created.users.push(row.id);
  return row;
}

const single = index => ({
  type: 'SINGLE',
  text: `Bulk single ${index}?`,
  options: { A: 'Correct', B: 'Wrong' },
  correctKeys: ['A']
});
const multi = index => ({
  type: 'MULTI',
  text: `Bulk multi ${index}?`,
  options: { A: 'Wrong', B: 'Correct', C: 'Correct' },
  correctKeys: ['B', 'C']
});

async function exam(createdById, questions, { timerEnabled = false, serverEndAt } = {}) {
  const row = await prisma.exam.create({
    data: {
      title: `${runId} exam`,
      subjectName: 'Bulk QA',
      durationMinutes: 30,
      timerEnabled,
      status: 'PUBLISHED',
      startAt: new Date(Date.now() - 60_000),
      endAt: new Date(Date.now() + 3_600_000),
      publishedAt: new Date(),
      createdById
    }
  });
  created.exams.push(row.id);
  const saved = [];
  for (const [index, question] of questions.entries()) {
    saved.push(await prisma.question.create({
      data: { examId: row.id, sortOrder: index + 1, points: 1, remark: 'fixture', ...question }
    }));
  }
  return { exam: row, questions: saved };
}

// Each scenario gets its own exam: ExamAttempt is unique on (examId, userId).
async function scenario({ questions = [single(1), multi(2)], timerEnabled = false, serverEndAt } = {}) {
  const createdExam = await exam(teacher.id, questions, { timerEnabled, serverEndAt });
  const attempt = await prisma.examAttempt.create({
    data: {
      examId: createdExam.exam.id,
      userId: student.id,
      status: 'IN_PROGRESS',
      serverEndAt: serverEndAt || new Date(Date.now() + 3_600_000)
    }
  });
  return { ...createdExam, attemptId: attempt.id };
}

let teacher, student, otherStudent, cookie, csrf;

const answer = (question, selected = ['A']) => ({ questionId: question.id, selected });
const rows = attemptId => prisma.attemptAnswer.findMany({ where: { attemptId }, orderBy: { questionId: 'asc' } });

function save(attemptId, answers, asCookie = cookie, asCsrf = csrf) {
  return app.inject({
    method: 'PATCH',
    url: `/api/attempts/${attemptId}/answers`,
    headers: { cookie: asCookie, 'x-csrf-token': asCsrf },
    payload: { answers }
  });
}

before(async () => {
  app = await buildApp();
  teacher = await user('ADMIN');
  student = await user('STUDENT');
  otherStudent = await user('STUDENT');
  const session = await createSession({ userId: student.id, request: { ip: '127.0.0.1', headers: { 'user-agent': 'bulk-test' } } });
  const { env } = await import('../src/config/env.js');
  cookie = `${env.sessionCookieName}=${session.rawToken}`;
  csrf = csrfTokenForSession(session.rawToken);
});

after(async () => {
  await prisma.auditLog.deleteMany({ where: { actorId: { in: created.users } } });
  await prisma.exam.deleteMany({ where: { id: { in: created.exams } } });
  await prisma.examFolder.deleteMany({ where: { id: { in: created.folders } } });
  await prisma.examGroup.deleteMany({ where: { id: { in: created.groups } } });
  await prisma.user.deleteMany({ where: { id: { in: created.users } } });
  await app.close();
});

test('concurrent starts reuse one attempt and keep questions locked while published', async () => {
  const fixture = await exam(teacher.id, [single(1)], { timerEnabled: true });
  const start = () => app.inject({
    method: 'POST',
    url: `/api/exams/${fixture.exam.id}/start`,
    headers: { cookie, 'x-csrf-token': csrf }
  });
  const started = await Promise.all([start(), start()]);
  for (const response of started) assert.equal(response.statusCode, 200, response.body);
  const [first, second] = started.map(response => response.json());
  assert.deepEqual(first, second);
  assert.equal(first.attempt.serverEndAt, fixture.exam.endAt.toISOString());
  assert.ok(!('correctKeys' in first.exam.questions[0]));
  assert.ok(!('remark' in first.exam.questions[0]));
  assert.equal(await prisma.examAttempt.count({ where: { examId: fixture.exam.id } }), 1);
  assert.equal(await prisma.auditLog.count({ where: { entityId: first.attempt.id, action: 'ATTEMPT_STARTED' } }), 2);

  const session = await createSession({ userId: teacher.id, request: { ip: '127.0.0.1', headers: {} } });
  const { env } = await import('../src/config/env.js');
  const updated = await app.inject({
    method: 'PATCH',
    url: `/api/questions/${fixture.questions[0].id}`,
    headers: {
      cookie: `${env.sessionCookieName}=${session.rawToken}`, 'x-csrf-token': csrfTokenForSession(session.rawToken)
    },
    payload: { text: 'Updated question?' }
  });
  assert.equal(updated.statusCode, 400, updated.body);
  assert.equal(updated.json().error.message, 'Return the exam to Draft before changing questions');
  assert.equal((await start()).json().exam.questions[0].text, 'Bulk single 1?');
});

test('revoking folder enrollment voids the active attempt and prevents student writes', async () => {
  const { exam: paper, attemptId, questions } = await scenario();
  const group = await prisma.examGroup.create({
    data: { name: 'Revocable fixture', accessCode: `${runId}-revocation`.toUpperCase(), createdById: teacher.id }
  });
  created.groups.push(group.id);
  const folder = await prisma.examFolder.create({
    data: { name: 'Revocable fixture', createdById: teacher.id, accessGroupId: group.id }
  });
  created.folders.push(folder.id);
  const assigned = await prisma.exam.update({ where: { id: paper.id }, data: { folderId: folder.id } });
  assert.equal(assigned.groupId, group.id);
  await prisma.groupAllowedStudent.create({ data: { groupId: group.id, email: student.email } });
  const joined = await app.inject({
    method: 'POST', url: '/api/folder-access/join', headers: { cookie, 'x-csrf-token': csrf },
    payload: { accessCode: group.accessCode }
  });
  assert.equal(joined.statusCode, 200, joined.body);
  const { enrollment } = joined.json();
  const invitation = await prisma.groupAllowedStudent.findUnique({
    where: { groupId_email: { groupId: group.id, email: student.email } }
  });
  assert.equal(invitation.claimedUserId, student.id);
  assert.equal((await save(attemptId, [answer(questions[0])])).statusCode, 200);
  const staff = await createSession({ userId: teacher.id, request: { ip: '127.0.0.1', headers: {} } });
  const { env } = await import('../src/config/env.js');
  const response = await app.inject({
    method: 'PATCH', url: `/api/folder-access/${group.id}/enrollments/${enrollment.id}`,
    headers: { cookie: `${env.sessionCookieName}=${staff.rawToken}`, 'x-csrf-token': csrfTokenForSession(staff.rawToken) },
    payload: { status: 'REVOKED' }
  });
  assert.equal(response.statusCode, 200, response.body);
  for (const rejected of [
    await save(attemptId, [answer(questions[0], ['B'])]),
    await app.inject({ method: 'POST', url: `/api/attempts/${attemptId}/proctor-heartbeat`, headers: { cookie, 'x-csrf-token': csrf }, payload: {} }),
    await app.inject({ method: 'POST', url: `/api/attempts/${attemptId}/submit`, headers: { cookie, 'x-csrf-token': csrf } })
  ]) {
    assert.equal(rejected.statusCode, 403, rejected.body);
    assert.equal(rejected.json().error.code, 'ENROLLMENT_REVOKED');
  }
  const stored = await prisma.examAttempt.findUnique({ where: { id: attemptId }, include: { answers: true } });
  assert.equal(stored.status, 'VOIDED');
  assert.equal(stored.submissionHash, null);
  assert.deepEqual(stored.answers[0].selected, ['A']);
});

test('first autosave inserts one row per answer', async () => {
  const { attemptId, questions } = await scenario();
  const response = await save(attemptId, [answer(questions[0]), answer(questions[1], ['B'])]);
  assert.equal(response.statusCode, 200);
  const stored = await rows(attemptId);
  assert.equal(stored.length, 2);
  assert.ok(stored.every(entry => entry.savedAt.toISOString() === response.json().savedAt));
});

test('autosave repairs a previously recorded timestamp ahead of the server clock', async () => {
  const { attemptId, questions } = await scenario();
  await save(attemptId, [answer(questions[0])]);
  await prisma.attemptAnswer.updateMany({
    where: { attemptId }, data: { savedAt: new Date(Date.now() + 5 * 3600_000) }
  });
  const response = await save(attemptId, [answer(questions[0], ['B'])]);
  assert.equal(response.statusCode, 200);
  const [stored] = await rows(attemptId);
  assert.deepEqual(stored.selected, ['B']);
  assert.equal(stored.savedAt.toISOString(), response.json().savedAt);
});

test('repeated autosave updates rows without duplicating them', async () => {
  const { attemptId, questions } = await scenario();
  await save(attemptId, [answer(questions[0])]);
  const first = await rows(attemptId);
  await new Promise(resolve => setTimeout(resolve, 10));
  const response = await save(attemptId, [answer(questions[0], ['B'])]);
  const second = await rows(attemptId);
  assert.equal(response.statusCode, 200);
  assert.equal(second.length, 1);
  assert.deepEqual(second[0].selected, ['B']);
  assert.ok(second[0].savedAt > first[0].savedAt);
});

test('autosave inserts new answers alongside existing ones', async () => {
  const { attemptId, questions } = await scenario();
  await save(attemptId, [answer(questions[0])]);
  const response = await save(attemptId, [answer(questions[0], ['A']), answer(questions[1], ['B'])]);
  assert.equal(response.statusCode, 200);
  assert.equal((await rows(attemptId)).length, 2);
});

test('an empty answer list is rejected without writing', async () => {
  const { attemptId } = await scenario();
  const response = await save(attemptId, []);
  assert.equal(response.statusCode, 400);
  assert.equal((await rows(attemptId)).length, 0);
});

test('unknown question ids are rejected without writing', async () => {
  const { attemptId } = await scenario();
  const response = await save(attemptId, [{ questionId: 'not-a-question', selected: ['A'] }]);
  assert.equal(response.statusCode, 400);
  assert.equal((await rows(attemptId)).length, 0);
});

test('questions from another exam are rejected without writing', async () => {
  const other = await exam(teacher.id, [single(9)]);
  const { attemptId } = await scenario();
  const response = await save(attemptId, [answer(other.questions[0])]);
  assert.equal(response.statusCode, 400);
  assert.equal((await rows(attemptId)).length, 0);
});

test('another student cannot autosave an attempt', async () => {
  const { attemptId, questions } = await scenario();
  const foreign = await createSession({ userId: otherStudent.id, request: { ip: '127.0.0.1', headers: {} } });
  const { env } = await import('../src/config/env.js');
  const response = await save(
    attemptId, [answer(questions[0])],
    `${env.sessionCookieName}=${foreign.rawToken}`, csrfTokenForSession(foreign.rawToken)
  );
  assert.equal(response.statusCode, 404);
  assert.equal((await rows(attemptId)).length, 0);
});

test('autosave after submission is locked and changes nothing', async () => {
  const { attemptId, questions } = await scenario();
  await save(attemptId, [answer(questions[0])]);
  const submit = await app.inject({
    method: 'POST', url: `/api/attempts/${attemptId}/submit`,
    headers: { cookie, 'x-csrf-token': csrf }, payload: {}
  });
  assert.equal(submit.statusCode, 200);
  const response = await save(attemptId, [answer(questions[1], ['B'])]);
  assert.equal(response.statusCode, 403);
  const stored = await rows(attemptId);
  assert.equal(stored.length, 1);
  assert.equal(stored[0].questionId, questions[0].id);
});

test('concurrent autosaves keep one row per question', async () => {
  const { attemptId, questions } = await scenario();
  const responses = await Promise.all([
    save(attemptId, [answer(questions[0], ['A'])]),
    save(attemptId, [answer(questions[0], ['B'])]),
    save(attemptId, [answer(questions[0], ['A']), answer(questions[1], ['B'])]),
    save(attemptId, [answer(questions[1], ['B', 'C'])]),
    save(attemptId, [answer(questions[0], ['B'])])
  ]);
  assert.ok(responses.every(response => response.statusCode === 200), JSON.stringify(responses.map(r => r.statusCode)));
  const stored = await rows(attemptId);
  assert.equal(stored.length, 2);
  assert.equal(new Set(stored.map(entry => entry.questionId)).size, 2);
});

test('autosave after expiry auto-submits and writes nothing', async () => {
  const { attemptId, questions } = await scenario({ timerEnabled: true, serverEndAt: new Date(Date.now() - 1000) });
  const response = await save(attemptId, [answer(questions[0])]);
  assert.equal(response.statusCode, 403);
  const stored = await prisma.examAttempt.findUnique({ where: { id: attemptId } });
  assert.equal(stored.status, 'AUTO_SUBMITTED');
  assert.equal((await rows(attemptId)).length, 0);
});

test('a late submit finalizes stored answers once and returns the same result on retry', async () => {
  const { attemptId, questions } = await scenario({ timerEnabled: true, serverEndAt: new Date(Date.now() - 1000) });
  await prisma.attemptAnswer.create({
    data: { attemptId, questionId: questions[0].id, selected: ['A'] }
  });
  const submit = () => app.inject({
    method: 'POST', url: `/api/attempts/${attemptId}/submit`, headers: { cookie, 'x-csrf-token': csrf }
  });
  const first = await submit();
  const second = await submit();
  assert.equal(first.statusCode, 200);
  assert.equal(second.statusCode, 200);
  assert.equal(first.json().attempt.status, 'AUTO_SUBMITTED');
  assert.deepEqual(second.json(), first.json());
});

test('autosave racing submission leaves a consistent attempt', async () => {
  const { attemptId, questions } = await scenario();
  const [saveResponse, submitResponse] = await Promise.all([
    save(attemptId, [answer(questions[0]), answer(questions[1], ['B'])]),
    app.inject({ method: 'POST', url: `/api/attempts/${attemptId}/submit`, headers: { cookie, 'x-csrf-token': csrf }, payload: {} })
  ]);
  assert.ok([200, 403].includes(saveResponse.statusCode), `unexpected autosave status ${saveResponse.statusCode}`);
  assert.ok([200, 403].includes(submitResponse.statusCode), `unexpected submit status ${submitResponse.statusCode}`);
  const stored = await prisma.examAttempt.findUnique({ where: { id: attemptId } });
  assert.ok(['SUBMITTED', 'AUTO_SUBMITTED'].includes(stored.status), `unexpected status ${stored.status}`);
  const saved = await rows(attemptId);
  assert.equal(new Set(saved.map(entry => entry.questionId)).size, saved.length);
});

test('a large exam autosaves every answer in one request', async () => {
  const questions = Array.from({ length: 60 }, (_, index) => (index % 2 ? multi(index) : single(index)));
  const { attemptId, questions: saved } = await scenario({ questions });
  const started = performance.now();
  const response = await save(attemptId, saved.map(question => answer(question, question.type === 'MULTI' ? ['B'] : ['A'])));
  const elapsed = Math.round(performance.now() - started);
  assert.equal(response.statusCode, 200);
  assert.equal((await rows(attemptId)).length, 60);
  assert.ok(elapsed < 2000, `60-answer autosave took ${elapsed} ms`);
  return { elapsed };
});

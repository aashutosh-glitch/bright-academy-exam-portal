import test from 'node:test';
import assert from 'node:assert/strict';

process.env.SESSION_SECRET = 'test-only-configuration-for-fixture';
process.env.DATABASE_URL = 'postgresql://unused:unused@localhost/unused_test';
process.env.GMAIL_USER = 'fixture@gmail.com';
process.env.GMAIL_APP_PASSWORD = 'fixture';
const { prisma } = await import('../src/db/prisma.js');
const { missedQuestionNumbers } = await import('../src/services/gradingService.js');
const { personalEndAt } = await import('../src/utils/examSchedule.js');
const { registerAttemptRoutes } = await import('../src/routes/attemptRoutes.js');
const { registerReviewRoutes } = await import('../src/routes/reviewRoutes.js');
const { registerExamRoutes } = await import('../src/routes/examRoutes.js');

const MIN = 60000;
const at = minutes => new Date(Date.UTC(2026, 11, 21, 9, 0) + minutes * MIN);

function mockQuery(t, delegate, key, implementation) {
  const original = delegate[key];
  delegate[key] = implementation;
  t.after(() => { delegate[key] = original; });
}

async function routes() {
  const found = {};
  const app = Object.fromEntries(['get', 'post', 'patch', 'put', 'delete'].map(verb =>
    [verb, (path, options, fn) => { found[`${verb} ${path}`] = fn; }]));
  await registerAttemptRoutes(app, { prefix: '/api' });
  await registerReviewRoutes(app, { prefix: '/api' });
  await registerExamRoutes(app, { prefix: '/api/exams' });
  return found;
}

const student = { auth: { user: { id: 'student', role: 'STUDENT' } }, params: { examId: 'paper' }, headers: {} };
const teacher = body => ({ auth: { user: { id: 'teacher', role: 'TEACHER' } }, params: { id: 'paper', sectionId: 'dec' }, body, headers: {} });

// A student in the December section starting a scheduled paper; returns the attempt the server would create.
async function startAs(t, { kind, schedule, now, earlierMocks = [], submitted = [] }) {
  t.mock.timers.enable({ apis: ['Date'], now: now.getTime() });
  const api = await routes();
  let created = null;
  mockQuery(t, prisma.exam, 'findUnique', async () => ({
    id: 'paper', kind, status: 'PUBLISHED', timerEnabled: true, groupId: null, subjectName: 'FA',
    startAt: at(-100000), endAt: at(-99000), questions: [{ id: 'q', type: 'SINGLE', options: { A: 'x' } }]
  }));
  mockQuery(t, prisma.studentProfile, 'findUnique', async () => ({ studentSectionId: 'dec' }));
  mockQuery(t, prisma.examSchedule, 'findUnique', async () => schedule);
  mockQuery(t, prisma.examAttempt, 'findUnique', async () => null);
  mockQuery(t, prisma.examSchedule, 'findMany', async () => earlierMocks);
  mockQuery(t, prisma.examAttempt, 'findMany', async () => submitted.map(examId => ({ examId })));
  mockQuery(t, prisma.examAttempt, 'create', async ({ data }) => (created = { id: 'attempt', answers: [], ...data }));
  mockQuery(t, prisma.auditLog, 'create', async () => ({}));
  const result = await api['post /api/exams/:examId/start'](student);
  return { created, result };
}

test('personal end time: full length from starting, never past the close', () => {
  const schedule = { startAt: at(0), endAt: at(180), durationMinutes: 60 };
  assert.deepEqual(personalEndAt(schedule, at(10)), at(70));
  assert.deepEqual(personalEndAt(schedule, at(150)), at(180));
});

test('weekly test: nobody starts early and everyone finishes together', async t => {
  const schedule = { id: 'weekly-dec', startAt: at(0), endAt: at(60), durationMinutes: 60 };
  await assert.rejects(startAs(t, { kind: 'WEEKLY', schedule, now: at(-1) }), /Exam is not open/);
});

test('weekly test: a late joiner only gets the time left', async t => {
  const schedule = { id: 'weekly-dec', startAt: at(0), endAt: at(60), durationMinutes: 60 };
  const { created, result } = await startAs(t, { kind: 'WEEKLY', schedule, now: at(20) });
  assert.deepEqual(created.serverEndAt, at(60));
  assert.equal(created.scheduleId, 'weekly-dec');
  // The student sees the section's own dates, not the paper's placeholders.
  assert.deepEqual(result.exam.startAt, at(0));
  assert.deepEqual(result.exam.endAt, at(60));
});

test('mock: each student gets the full length from when they start', async t => {
  const schedule = { id: 'mock-dec', startAt: at(0), endAt: at(7 * 24 * 60), durationMinutes: 180 };
  const { created } = await startAs(t, { kind: 'MOCK', schedule, now: at(2000) });
  assert.deepEqual(created.serverEndAt, at(2180));
});

test('mock: a student starting near the close is stopped at the close', async t => {
  const schedule = { id: 'mock-dec', startAt: at(0), endAt: at(600), durationMinutes: 180 };
  const { created } = await startAs(t, { kind: 'MOCK', schedule, now: at(500) });
  assert.deepEqual(created.serverEndAt, at(600));
});

test('mock: closed after its window', async t => {
  const schedule = { id: 'mock-dec', startAt: at(0), endAt: at(600), durationMinutes: 180 };
  await assert.rejects(startAs(t, { kind: 'MOCK', schedule, now: at(600) }), /Exam is not open/);
});

test('a paper not scheduled for the student\'s section cannot be started', async t => {
  await assert.rejects(startAs(t, { kind: 'MOCK', schedule: null, now: at(0) }), /not scheduled for your section/);
});

test('weekly test answers stay hidden until the student\'s own section time closes', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: at(100).getTime() });
  const api = await routes();
  const exam = { id: 'paper', kind: 'WEEKLY', reviewEnabled: true, timerEnabled: true, groupId: null, endAt: at(-99000), questions: [] };
  let sectionCloses = at(600);
  mockQuery(t, prisma.exam, 'findUnique', async () => exam);
  mockQuery(t, prisma.examAttempt, 'findMany', async () => []);
  mockQuery(t, prisma.examAttempt, 'findUnique', async ({ select }) => select
    ? { schedule: { endAt: sectionCloses } }
    : { status: 'SUBMITTED', answers: [] });
  await assert.rejects(api['get /api/exams/:examId/review'](student), /Review opens after the exam closes/);
  sectionCloses = at(50);
  assert.equal((await api['get /api/exams/:examId/review'](student)).exam.id, 'paper');
});

test('scheduling: a weekly test closes at start + length; a mock needs a long enough window', async t => {
  const api = await routes();
  let kind = 'WEEKLY';
  const saved = [];
  mockQuery(t, prisma.exam, 'findUnique', async () => ({ id: 'paper', kind, createdById: 'teacher', subjectName: 'FA' }));
  mockQuery(t, prisma.examSchedule, 'findMany', async () => []);
  mockQuery(t, prisma.studentSection, 'findUnique', async () => ({ id: 'dec', name: 'December intake' }));
  mockQuery(t, prisma.examSchedule, 'findUnique', async () => null);
  mockQuery(t, prisma.auditLog, 'create', async () => ({}));
  mockQuery(t, prisma, '$transaction', async fn => fn({
    examSchedule: { upsert: async ({ create }) => { saved.push(create); return { id: 's', ...create }; } },
    examAttempt: { findMany: async () => [], update: async () => ({}) }
  }));
  const start = new Date(Date.UTC(new Date().getUTCFullYear(), 0, 10, 9, 0));
  const iso = minutes => new Date(start.getTime() + minutes * MIN).toISOString();

  await api['put /api/exams/:id/schedules/:sectionId'](teacher({ startAt: iso(0), durationMinutes: 90 }));
  assert.equal(saved[0].endAt.toISOString(), iso(90));

  kind = 'MOCK';
  await assert.rejects(api['put /api/exams/:id/schedules/:sectionId'](teacher({ startAt: iso(0), durationMinutes: 180 })), /Give this mock a number/);
  await assert.rejects(api['put /api/exams/:id/schedules/:sectionId'](teacher({ startAt: iso(0), endAt: iso(60), durationMinutes: 180, mockNumber: 1 })), /at least as long/);
  // On demand: no closing date is needed.
  await api['put /api/exams/:id/schedules/:sectionId'](teacher({ startAt: iso(0), durationMinutes: 180, mockNumber: 1 }));
  assert.equal(saved[1].endAt, null);
  assert.equal(saved[1].mockNumber, 1);
  await api['put /api/exams/:id/schedules/:sectionId'](teacher({ startAt: iso(0), endAt: iso(7 * 24 * 60), durationMinutes: 180, mockNumber: 2 }));
  assert.equal(saved[2].endAt.toISOString(), iso(7 * 24 * 60));

  kind = null;
  await assert.rejects(api['put /api/exams/:id/schedules/:sectionId'](teacher({ startAt: iso(0), durationMinutes: 60 })), /Weekly test or Mock/);
});

test('a section\'s schedule is kept once its students have started, so their results stay', async t => {
  const api = await routes();
  mockQuery(t, prisma.exam, 'findUnique', async () => ({ id: 'paper', kind: 'WEEKLY', createdById: 'teacher' }));
  mockQuery(t, prisma.examSchedule, 'findUnique', async () => ({ id: 's', _count: { attempts: 3 } }));
  mockQuery(t, prisma.examSchedule, 'delete', async () => { throw new Error('must not delete'); });
  await assert.rejects(api['delete /api/exams/:id/schedules/:sectionId'](teacher()), /stays with their results/);
});

test('students see a scheduled paper with their own section\'s dates', async t => {
  const api = await routes();
  mockQuery(t, prisma, '$queryRaw', async () => []);
  mockQuery(t, prisma.studentProfile, 'findUnique', async () => ({ studentSectionId: 'mar' }));
  mockQuery(t, prisma.exam, 'findMany', async ({ include }) => {
    assert.deepEqual(include.schedules, { where: { sectionId: 'mar' } }, 'only the student\'s own section schedule is loaded');
    return [{
      id: 'paper', kind: 'WEEKLY', status: 'PUBLISHED', timerEnabled: true, startAt: at(-99000), endAt: at(-98000), durationMinutes: 60,
      group: null, _count: { questions: 5 },
      schedules: [{ id: 'mar-sitting', sectionId: 'mar', startAt: at(0), endAt: at(90), durationMinutes: 90 }]
    }];
  });
  const { exams } = await api['get /api/exams'](student);
  assert.deepEqual([exams[0].startAt, exams[0].endAt, exams[0].durationMinutes], [at(0), at(90), 90]);
  assert.equal(exams[0].schedules, undefined, 'other sections\' schedules are not sent to students');
});

test('mock: on demand with no closing date, the student gets the full length whenever they start', async t => {
  const schedule = { id: 'mock-dec', startAt: at(0), endAt: null, durationMinutes: 180 };
  assert.deepEqual(personalEndAt(schedule, at(50000)), at(50180));
  await assert.rejects(startAs(t, { kind: 'MOCK', schedule, now: at(-1) }), /Exam is not open/);
});

test('mock: on demand start with no closing date', async t => {
  const schedule = { id: 'mock-dec', startAt: at(0), endAt: null, durationMinutes: 180 };
  const { created, result } = await startAs(t, { kind: 'MOCK', schedule, now: at(50000) });
  assert.deepEqual(created.serverEndAt, at(50180));
  assert.equal(result.exam.endAt, null);
});

test('mocks unlock in order: Mock 2 waits until Mock 1 is submitted, whatever the score', async t => {
  const schedule = { id: 'mock2-dec', sectionId: 'dec', startAt: at(0), endAt: null, durationMinutes: 180, mockNumber: 2 };
  const earlierMocks = [
    { examId: 'mock1', mockNumber: 1, exam: { subjectName: ' fa ' } },
    { examId: 'other-subject', mockNumber: 1, exam: { subjectName: 'MA' } }
  ];
  await assert.rejects(startAs(t, { kind: 'MOCK', schedule, now: at(10), earlierMocks }), /Finish Mock 1 first/);
});

test('mocks unlock in order: Mock 2 opens once Mock 1 is submitted', async t => {
  const schedule = { id: 'mock2-dec', sectionId: 'dec', startAt: at(0), endAt: null, durationMinutes: 180, mockNumber: 2 };
  const earlierMocks = [{ examId: 'mock1', mockNumber: 1, exam: { subjectName: 'FA' } }];
  const { created } = await startAs(t, { kind: 'MOCK', schedule, now: at(10), earlierMocks, submitted: ['mock1'] });
  assert.equal(created.scheduleId, 'mock2-dec');
});

test('mocks unlock in order: a gap in numbering waits for the closest earlier mock', async t => {
  const schedule = { id: 'mock5-dec', sectionId: 'dec', startAt: at(0), endAt: null, durationMinutes: 180, mockNumber: 5 };
  const earlierMocks = [
    { examId: 'mock1', mockNumber: 1, exam: { subjectName: 'FA' } },
    { examId: 'mock3', mockNumber: 3, exam: { subjectName: 'FA' } },
    { examId: 'mock7', mockNumber: 7, exam: { subjectName: 'FA' } }
  ];
  await assert.rejects(startAs(t, { kind: 'MOCK', schedule, now: at(10), earlierMocks, submitted: ['mock1'] }), /Finish Mock 3 first/);
});

test('students see which mock is locked on their list', async t => {
  const api = await routes();
  mockQuery(t, prisma, '$queryRaw', async () => []);
  mockQuery(t, prisma.studentProfile, 'findUnique', async () => ({ studentSectionId: 'dec' }));
  const paper = (id, mockNumber, released) => ({
    id, kind: 'MOCK', subjectName: 'FA', status: 'PUBLISHED', timerEnabled: true, startAt: at(-99000), endAt: at(-98000), durationMinutes: 180,
    group: null, _count: { questions: 5 },
    schedules: [{ id: `${id}-dec`, sectionId: 'dec', startAt: at(0), endAt: null, durationMinutes: 180, mockNumber, answersReleasedAt: released }]
  });
  mockQuery(t, prisma.exam, 'findMany', async () => [paper('mock1', 1, at(5)), paper('mock2', 2, null)]);
  mockQuery(t, prisma.examSchedule, 'findMany', async () => [
    { examId: 'mock1', mockNumber: 1, exam: { subjectName: 'FA' } },
    { examId: 'mock2', mockNumber: 2, exam: { subjectName: 'FA' } }
  ]);
  mockQuery(t, prisma.examAttempt, 'findMany', async () => []);
  const { exams } = await api['get /api/exams'](student);
  const byId = Object.fromEntries(exams.map(exam => [exam.id, exam]));
  assert.equal(byId.mock1.lockedBy, null);
  assert.equal(byId.mock2.lockedBy, 1);
  assert.equal(byId.mock1.endAt, null);
  assert.deepEqual([byId.mock1.answersReleased, byId.mock2.answersReleased], [true, false]);
});

test('scheduling: two mocks in one section and subject cannot share a number', async t => {
  const api = await routes();
  mockQuery(t, prisma.exam, 'findUnique', async () => ({ id: 'paper', kind: 'MOCK', createdById: 'teacher', subjectName: 'FA' }));
  mockQuery(t, prisma.studentSection, 'findUnique', async () => ({ id: 'dec', name: 'December intake' }));
  mockQuery(t, prisma.examSchedule, 'findMany', async () => [
    { exam: { title: 'MA mock', subjectName: 'MA' } },
    { exam: { title: 'FA mock A', subjectName: 'fa' } }
  ]);
  mockQuery(t, prisma, '$transaction', async () => { throw new Error('must not save'); });
  const startAt = new Date(Date.UTC(new Date().getUTCFullYear(), 0, 10, 9, 0)).toISOString();
  await assert.rejects(api['put /api/exams/:id/schedules/:sectionId'](teacher({ startAt, durationMinutes: 180, mockNumber: 1 })), /Mock 1 for FA in this section is already "FA mock A"/);
});

test('mock answers stay hidden from a section until the teacher releases them, even after it closes', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: at(100000).getTime() });
  const api = await routes();
  const exam = { id: 'paper', kind: 'MOCK', reviewEnabled: false, timerEnabled: true, groupId: null, endAt: at(-99000), questions: [] };
  let releasedAt = null;
  mockQuery(t, prisma.exam, 'findUnique', async () => exam);
  mockQuery(t, prisma.examAttempt, 'findMany', async () => []);
  mockQuery(t, prisma.examAttempt, 'findUnique', async ({ select }) => select
    ? { schedule: { endAt: at(600), answersReleasedAt: releasedAt } }
    : { status: 'SUBMITTED', answers: [] });
  await assert.rejects(api['get /api/exams/:examId/review'](student), /not been released yet/);
  releasedAt = at(99999);
  assert.equal((await api['get /api/exams/:examId/review'](student)).exam.id, 'paper');
});

test('releasing mock answers is per section and only for mocks', async t => {
  const api = await routes();
  let kind = 'WEEKLY';
  let data = null;
  mockQuery(t, prisma.exam, 'findUnique', async () => ({ id: 'paper', kind, createdById: 'teacher' }));
  mockQuery(t, prisma.examSchedule, 'findUnique', async () => ({ id: 's' }));
  mockQuery(t, prisma.examSchedule, 'update', async args => { data = args; return { id: 's', ...args.data }; });
  mockQuery(t, prisma.auditLog, 'create', async () => ({}));
  const release = released => api['patch /api/exams/:id/schedules/:sectionId/answers'](teacher({ released }));
  await assert.rejects(release(true), /only for mocks/);
  kind = 'MOCK';
  await release(true);
  assert.deepEqual(data.where, { examId_sectionId: { examId: 'paper', sectionId: 'dec' } });
  assert.ok(data.data.answersReleasedAt instanceof Date);
  await release(false);
  assert.equal(data.data.answersReleasedAt, null);
});

test('mock results list the questions that missed marks, numbered as the student saw them', () => {
  const questions = [
    { id: 'q1', type: 'SINGLE', correctKeys: ['A'], points: 2 },
    { id: 'q2', type: 'SINGLE', correctKeys: ['B'], points: 2, options: { __caseId: 'case' } },
    { id: 'q3', type: 'SINGLE', correctKeys: ['C'], points: 2, options: { __caseId: 'case' } },
    { id: 'q4', type: 'MULTI', correctKeys: ['A', 'B'], points: 2 },
    { id: 'q5', type: 'WRITTEN', correctKeys: [], points: 5 },
    { id: 'q6', type: 'WRITTEN', correctKeys: [], points: 5 },
    { id: 'q7', type: 'SINGLE', correctKeys: ['D'], points: 1 }
  ];
  const answers = [
    { questionId: 'q1', selected: ['A'] },
    { questionId: 'q2', selected: ['B'] },
    { questionId: 'q3', selected: ['A'] }, // the case study (Question 2) loses a mark
    { questionId: 'q4', selected: ['A', 'B'] },
    { questionId: 'q5', selected: ['My answer'] }, // awaiting marking: not listed yet
    { questionId: 'q6', selected: ['Partly right'], marksAwarded: 3 }
    // q7 unanswered counts as missed
  ];
  assert.deepEqual(missedQuestionNumbers(questions, answers), [2, 5, 6]);
});

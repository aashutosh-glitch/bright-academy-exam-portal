import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { driveVideoPreview } from '../src/utils/driveVideo.js';

process.env.NODE_ENV = 'test';
process.env.SESSION_SECRET ||= 'review-media-fixture-secret';
process.env.DATABASE_URL ||= 'postgresql://unused:unused@127.0.0.1/unused_test';
const { prisma } = await import('../src/db/prisma.js');
const { registerReviewRoutes } = await import('../src/exam/reviewRoutes.js');
const { registerQuestionRoutes } = await import('../src/routes/questionRoutes.js');
const { auditSnapshot } = await import('../src/utils/audit.js');

const fileId = '0123456789_abc-DEF';
const preview = `https://drive.google.com/file/d/${fileId}/preview`;
const view = `https://drive.google.com/file/d/${fileId}/view?usp=sharing`;
const legacy = 'data:video/mp4;base64,AAAA';

function routes(register) {
  const handlers = {};
  const fakeApp = Object.fromEntries(['get', 'post', 'patch', 'delete'].map(method =>
    [method, (path, _options, handler) => { handlers[`${method} ${path}`] = handler; }]));
  return register(fakeApp, { prefix: '/api' }).then(() => handlers);
}

function mock(t, delegate, method, callback) {
  const original = delegate[method];
  delegate[method] = callback;
  t.after(() => { delegate[method] = original; });
}

test('Drive URL validation is consistent in the API and browser', () => {
  const source = readFileSync(new URL('../../js/shared/review-video.js', import.meta.url), 'utf8');
  const frontend = runInNewContext(source + '\ndriveVideoPreview;', { URL });
  for (const url of [
    preview, view, `https://drive.google.com/file/d/${fileId}`,
    `https://drive.google.com/open?id=${fileId}`,
    `https://drive.google.com/uc?export=download&id=${fileId}`
  ]) {
    assert.equal(driveVideoPreview(url), preview);
    assert.equal(frontend(url), preview);
  }
  for (const url of [
    '', legacy, preview.replace('https:', 'http:'), preview.replace('drive.google.com', 'drive.google.com.example.com'),
    preview.replace('drive.google.com', 'someone@drive.google.com'), preview.replace('drive.google.com', 'drive.google.com:443'),
    `https://drive.google.com/open?id=${fileId}&id=${fileId}`,
    `https://drive.google.com/drive/folders/${fileId}`, 'https://drive.google.com/open?id=short',
    `https://drive.google.com/file/d/${fileId}/edit`, `https://drive.google.com/open?id=${fileId}%2Fbad`,
    `${preview}?unexpected=fixture`, `${preview}#chapter`
  ]) {
    assert.equal(driveVideoPreview(url), '');
    assert.equal(frontend(url), '');
  }
});

test('question updates normalize links, clear the attachment, and preserve unchanged legacy media', async t => {
  const handlers = await routes(registerQuestionRoutes);
  const save = handlers['patch /api/questions/:id'];
  const existing = {
    id: 'q', exam: { createdById: 'teacher' }, type: 'SINGLE', text: 'Test question',
    options: { A: 'One', B: 'Two' }, correctKeys: ['A'], points: 1, remarkVideoUrl: legacy
  };
  let snapshots;
  let updates = 0;
  mock(t, prisma.question, 'findUnique', async () => existing);
  mock(t, prisma.question, 'update', async ({ data }) => { updates++; return { ...existing, ...data }; });
  mock(t, prisma.auditLog, 'create', async ({ data }) => { snapshots = data; });
  const request = { params: { id: 'q' }, auth: { user: { id: 'teacher', role: 'TEACHER' } } };
  await assert.rejects(save({ ...request, body: { remarkVideoUrl: legacy } }), { statusCode: 400 });
  await assert.rejects(save({ ...request, body: { remarkVideoUrl: 'https://example.com/video.mp4' } }), { statusCode: 400 });
  assert.equal(updates, 0);
  assert.equal((await save({ ...request, body: { remarkVideoUrl: view } })).question.remarkVideoUrl, preview);
  assert.equal(snapshots.before.remarkVideoUrl, `[base64-media omitted: ${legacy.length} chars]`);
  assert.equal((await save({ ...request, body: { text: 'Edited question' } })).question.remarkVideoUrl, legacy);
  for (const value of ['', null]) {
    assert.equal((await save({ ...request, body: { remarkVideoUrl: value } })).question.remarkVideoUrl, value);
  }
});

test('review rejects closed, out-of-scope, timed, and incomplete access before reading questions', async t => {
  const handlers = await routes(registerReviewRoutes);
  const read = handlers['get /api/exams/:examId/review'];
  const exam = { id: 'exam', createdById: 'owner', reviewEnabled: false, timerEnabled: false };
  let status = 'IN_PROGRESS';
  let questionReads = 0;
  mock(t, prisma.exam, 'findUnique', async ({ select }) => {
    assert.ok(select && !select.questions);
    return exam;
  });
  mock(t, prisma.groupEnrollment, 'findUnique', async () => null);
  mock(t, prisma.examAttempt, 'findMany', async () => []);
  mock(t, prisma.examAttempt, 'findUnique', async args => {
    if (questionReads === 0) assert.deepEqual(args.select, { status: true });
    return status && { status, answers: [] };
  });
  mock(t, prisma.question, 'findMany', async () => {
    questionReads++;
    return [{ remarkVideoUrl: legacy }];
  });
  const request = role => ({ params: { examId: 'exam' }, auth: { user: { id: 'reader', role } } });
  await assert.rejects(read(request('STUDENT')), { statusCode: 403 });
  await assert.rejects(read(request('TEACHER')), { statusCode: 403 });
  Object.assign(exam, { reviewEnabled: true, groupId: 'folder' });
  await assert.rejects(read(request('STUDENT')), { statusCode: 403 });
  Object.assign(exam, { groupId: null, timerEnabled: true, endAt: new Date(Date.now() + 60_000) });
  await assert.rejects(read(request('STUDENT')), { statusCode: 403 });
  exam.timerEnabled = false;
  await assert.rejects(read(request('STUDENT')), { statusCode: 403 });
  status = null;
  await assert.rejects(read(request('STUDENT')), { statusCode: 404 });
  assert.equal(questionReads, 0);
  status = 'SUBMITTED';
  assert.equal((await read(request('STUDENT'))).exam.questions[0].remarkVideoUrl, legacy);
  assert.equal(questionReads, 1);
});

test('audit snapshots omit nested media but keep useful metadata and links', () => {
  const logo = 'data:image/svg+xml;base64,AAAA';
  assert.deepEqual(auditSnapshot('BrandSetting', { logoData: logo, settings: [{ video: legacy, link: preview }] }), {
    logoData: `[base64-media omitted: ${logo.length} chars]`,
    settings: [{ video: `[base64-media omitted: ${legacy.length} chars]`, link: preview }]
  });
});

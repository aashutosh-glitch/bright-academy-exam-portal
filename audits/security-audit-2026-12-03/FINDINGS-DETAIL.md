# Confirmed findings — detail

All paths are repository-relative. None of these were executed against the running application on this host (no OS-enforced sandbox); each `observed` statement is derived from the complete source path and is marked as source-verified. Use dummy accounts and a disposable local database to reproduce.

---

## 1. Teacher reads other accounts' TOTP MFA seeds — high

**Boundary:** TEACHER (lower trust) → authentication material of ADMIN/SUPER_ADMIN and any other user (higher trust).

**Trace, in order**

1. `backend/src/routes/auditRoutes.js:35` — `app.get(opts.prefix, { preHandler: requireTeacherOrAdmin() }, ...)`. Any TEACHER satisfies this.
2. `backend/src/routes/auditRoutes.js:22-23` — `auditShape` copies `log.before` and `log.after` into the response unchanged.
3. `backend/src/utils/audit.js:3` — `SECRET_KEYS = ['password','passwordHash','token','rawToken','sessionSecret']`.
4. `backend/src/utils/audit.js:24-25` — the row is written with `before: redact(before), after: redact(after)`; `redact` only replaces keys whose lowercase name contains one of `SECRET_KEYS`, so `mfaSecret` survives.
5. `backend/src/routes/userRoutes.js:275` — `USER_UPDATED` is written with `after: user`, where `user` came from `prisma.user.update({ ..., include: userInclude() })`, i.e. every scalar including `mfaSecret` and `passwordHash`.
6. `backend/src/routes/userRoutes.js:354` — `USER_DELETED` writes `before: existing`, the full deleted row.
7. `backend/src/utils/security.js:47` — `verifyTotp(secret, code)` accepts a code within ±1 step, so the disclosed seed produces valid codes.

**Dummy principal / resource:** attacker `teacher.attacker@example.test` (ACTIVE, role TEACHER); victim `admin.victim@example.test` (role ADMIN, `mfaEnabled=true`) whose record an administrator has just edited.

**Reproduction**

1. Sign in as the TEACHER in the portal origin (session cookie `ba_session` is `HttpOnly`; no `X-CSRF-Token` is needed for safe methods).
2. `GET /api/audit-logs?action=USER_UPDATED&limit=500`
3. In the JSON, find the row whose `entityId` is the victim's id and read `after.mfaSecret` (base32). Confirm `after.passwordHash` reads `[REDACTED]` in the same object — that contrast is the bug.
4. Generate a TOTP from that seed and submit it as `mfaCode` to `POST /api/auth/login` with the victim's password.

**Observed (source-verified):** the audit response contains a plaintext `mfaSecret` for the affected account along with `lastLoginIp` and `userAgent`; the step-4 login passes the second factor.

**Impact:** full defeat of the MFA second factor for any audited account, including administrators. Likelihood is high because account editing is routine.

**Smallest fix**

```js
// backend/src/utils/audit.js
const SECRET_KEYS = ['password', 'passwordhash', 'token', 'secret', 'hash'];

// backend/src/routes/auditRoutes.js
app.get(opts.prefix, { preHandler: requireAdmin() }, async (request) => { /* ... */ });

// backend/src/routes/userRoutes.js — stop storing whole models
const auditUser = user => ({ id: user.id, email: user.email, name: user.name, role: user.role, status: user.status });
await audit({ actorId: request.auth.user.id, action, entityType: 'User', entityId: user.id, request, before: auditUser(existing), after: auditUser(user) });
```

**Regression case:** create a user with `mfaSecret` set, run `USER_UPDATED`, then `GET /api/audit-logs` as ADMIN; assert that neither the stored row nor the response contains the seed, and that a TEACHER receives 403.

---

## 2. Public `GET /api/branding` returns webhook secrets — medium

**Boundary:** anonymous visitor → operational configuration (webhook endpoints and signing keys).

**Trace**

1. `backend/src/routes/brandingRoutes.js:176` — `app.get(opts.prefix, async () => ({ branding: await loadBrandSettings() }))`; no `preHandler`, and `/api/branding` is CSRF-exempt (`backend/src/middleware/csrf.js:6`), consistent with a public read.
2. `backend/src/routes/brandingRoutes.js:145` — `mergeBrandSettings` returns `{ ...defaultBrandSettings, ...settings, ... }`, so the `webhooks` array stored in `settings` passes through.
3. `backend/src/routes/webhookRoutes.js:135,138` — `POST /api/webhooks` pushes `{ url, secret, events, enabled, id, createdAt }` and persists it in `BrandSetting.settings.webhooks`.
4. `backend/src/routes/webhookRoutes.js:118` — the dedicated endpoint masks the same field (`secret: '***'`), showing the intended confidentiality.

**Reproduction:** after a teacher creates one webhook, `GET /api/branding` with no cookies and read `branding.webhooks[0].secret`.

**Observed (source-verified):** the anonymous response contains the unmasked HMAC secret. Consequence: an attacker can compute a valid `X-Webhook-Signature` and post to `POST /api/webhooks/incoming`; verified events only append an audit row, so impact is limited to forged audit entries and endpoint disclosure.

**Smallest fix:** project the public branding payload from an explicit allowlist of presentational fields and drop `webhooks` (and any other operational key).

**Regression case:** store a webhook, then assert `GET /api/branding` contains no `webhooks` key and no 16+ character secret-looking string.

---

## 3. Student WebSocket receives other candidates' proctoring traffic — medium

**Boundary:** STUDENT → other candidates' live exam activity (which candidate is where, violation events).

**Trace**

1. `backend/src/websocket/proctorSocket.js:26` — `/ws/proctor` accepts the upgrade for any allowed `Origin`; no role check.
2. `backend/src/websocket/proctorSocket.js:35,38` — session validation runs only on an incoming message.
3. `backend/src/websocket/proctorSocket.js:45` — the only role gate is `message.event === 'heartbeat' && auth.user.role === 'STUDENT'`, which governs *sending* acknowledgements.
4. `backend/src/routes/proctorRoutes.js:124` — heartbeat handler broadcasts `{ event:'proctor:heartbeat', data:{ attemptId, status, metadata, at } }` to `app.websocketServer?.clients?.forEach`.
5. `backend/src/routes/proctorRoutes.js:180` — proctor-event handler broadcasts the whole event, including `reason`, `severity` and `metadata`.
6. Contrast: `backend/src/routes/proctorRoutes.js:186-193` scopes the HTTP proctor feed by `createdById` — the intended authorization model.

**Reproduction:** as a STUDENT, open `new WebSocket('wss://<backend>/ws/proctor')` from the portal origin (the `ba_session` cookie is sent automatically), send `{"event":"heartbeat","attemptId":"<own attempt>"}` once so the handler authenticates the socket, then hold the socket open during an exam.

**Observed (source-verified):** the student socket receives `proctor:heartbeat` and `proctor:event` frames naming other attempts' ids, statuses and violation reasons.

**Smallest fix:** attach the authenticated role (and owned exam ids) to the socket after the first authenticated message, and filter the broadcast by that viewer instead of iterating all clients.

**Regression case:** two student sockets and one teacher socket; a heartbeat from student A must reach the teacher socket only, never student B's.

---

## 4. Unverified e-mail change claims an invite-only identity — medium

**Boundary:** STUDENT → another candidate's invite-only exam access; also identity integrity of audit records.

**Trace**

1. `backend/src/routes/profileRoutes.js:45` — `PATCH /api/profile` (own account, `requireAuth`).
2. `backend/src/routes/profileRoutes.js:48` — `const email = assertGmailEmail(body.email)` and then `prisma.user.update({ data: { email } })`; only format validation, no code, no password.
3. `backend/src/routes/authRoutes.js:43` — verification codes exist only for registration (`email-verification:<userId>`); no equivalent for profile e-mail changes.
4. `backend/src/routes/groupRoutes.js:163-175` — `autoActivateInviteOnlyGroupsForUser` selects groups where `allowedStudents: { some: { email } }` and creates ACTIVE enrollments on `GET /api/groups/mine`.
5. `backend/src/routes/groupRoutes.js:412,440` — `POST /api/groups/join` authorizes INVITE_ONLY groups on the same e-mail match.
6. `backend/src/utils/examAccess.js:13` — any ACTIVE enrollment satisfies `assertStudentCanAccessExam` for that group's exams.

**Dummy principal / resource:** attacker registers `attacker.own@example.test`; teacher T has allowlisted `victim.student@example.test` (not yet registered) for an INVITE_ONLY group containing an exam.

**Reproduction:** register and verify as a student; `GET /api/auth/csrf` for the token; `PATCH /api/profile` with `{"name":"Attacker","email":"victim.student@example.test","profileImageData":""}`; `GET /api/groups/mine`.

**Observed (source-verified):** the update succeeds and the groups listing now shows the INVITE_ONLY group with `enrollmentStatus: "ACTIVE"`, making its exams startable.

**Smallest fix:** treat an e-mail change like registration — require the current password plus a verification code for the new address, store it as `pendingEmail`, and only authorize allowlist/enrollment decisions after verification.

**Regression case:** `PATCH /api/profile` with a new e-mail must not change `User.email` until a code is confirmed, and `GET /api/groups/mine` must not auto-enroll on the unverified address.

---

## 5. `GET/PATCH /api/profile` return the password hash and TOTP seed — low

**Boundary:** server → the signed-in user's own browser (self-scoped; matters only under script injection or a hostile extension).

**Trace:** `backend/src/routes/profileRoutes.js:37-42` loads `findUnique` with no `select` and `return { user }`; `:91` returns the updated row the same way. `backend/src/routes/authRoutes.js:61` (`publicUser`) is the existing safe projection.

**Reproduction:** `GET /api/profile` while signed in; the response contains `user.passwordHash` (Argon2id) and `user.mfaSecret`.

**Smallest fix:** return an explicit profile projection (or `publicUser`) from both handlers.

**Regression case:** assert the profile response has no `passwordHash`/`mfaSecret` keys.

---

## 6. Teacher can attach their exam to a foreign group — low

**Boundary:** TEACHER → another teacher's access group and its student roster.

**Trace:** `backend/src/routes/examRoutes.js:102-110` (create) and `:169-171` (patch) only verify that the group exists; `backend/src/routes/groupRoutes.js:304` is the sibling path that enforces group ownership **and** per-exam ownership.

**Reproduction:** as TEACHER, `POST /api/exams` with `groupId` set to another teacher's group id, or `PATCH /api/exams/:id` to re-point an existing exam.

**Observed (source-verified):** the write succeeds; the exam appears to that group's students.

**Smallest fix:** whenever `groupId` is set, require `group.createdById === request.auth.user.id` or an ADMIN/SUPER_ADMIN role.

**Regression case:** a TEACHER posting an exam with a foreign `groupId` must receive 403.

---

## Nothing was applied

These code changes are recommendations for the owners. This audit did not modify target source, the database, or any deployed environment.

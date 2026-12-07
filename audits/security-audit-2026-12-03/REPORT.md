# Security audit — Bright Academy examination portal

## 1. Run profile, scope and execution statement

- **Profile:** `standard`. **Scope:** `backend/src`, `server.js`, `js/api`, `js/frontend-config.js`. Not in scope: `backend/.infra/` (vendored Postgres/Redis binary distribution), `backend/node_modules/`, generated root HTML pages, and the browser UI logic beyond the API bridge.
- **Source ref:** worktree at `8b350e3` with 11 modified files; modified files were reviewed as current source (dirty worktree recorded in `run-metadata.json`).
- **Budget:** none set. Agents spent: 1 parent (reconnaissance, reading, synthesis, verification) — no separate hunter sub-agents were launched, so all six phases ran inside the parent with its own independent re-reads. That is a **reduced-redundancy run**: candidates were validated by re-reading every cited line rather than by a blind second agent.
- **Execution:** `sandboxed-source-and-local-only`. **No target code was executed.** This host provides no OS-enforced sandbox (no isolated network namespace, no read-only target mount, no scratch-only writable root), and the project's own database must not be mutated. Every `confirmed` record below is therefore *source-complete*: the full path is read from current source, but the live HTTP response was not captured. Reproduction steps are given so an owner can confirm in one request each. Treat verdicts as source-verified, not runtime-verified.
- **Prior runs:** no prior `security-audit` ledger or `findings.json` exists for this repository, so nothing was carried forward and no root cause was excluded as already covered. The repository's other `audits/*` files are architecture/performance reviews, not security coverage.
- **Deferred / out of scope:** `CLIENT-SIDE.md`, `CLOUD-AND-DEPLOYMENT.md`, `DESKTOP-MOBILE-AND-LOCAL-IPC.md`, `AI-AND-LLM.md`, `MEMORY-SAFETY-AND-BINARY.md` (no client-side trust decisions, no IaC, no desktop/mobile client, no model surface, no native parsing in target code). The vendored runtime under `backend/.infra/` was excluded as third-party binaries, not target source.
- **Coverage:** this is a partial pass over a 16-unit ledger; it does not exhaust the application, and one unit remains unvalidated (see §5 and `NEEDS-VALIDATION.md`).

## 2. Security posture summary

The backend is unusually deliberate for its size: Argon2id passwords, hashed session tokens, HMAC CSRF derived from the session secret, per-route role guards, server-authoritative attempt timing, student question projection that strips answer keys, SSRF-hardened outbound webhooks with DNS pinning, and audit redaction of credential fields. The failures found are not missing primitives but **projection and scope errors at three seams**: what gets written into the audit trail, what a public branding payload carries, and which principals are allowed to observe proctoring traffic. Every confirmed issue is a disclosure or an over-broad write path, not an unauthenticated code-execution or SQL-level flaw. One systemic weakness is that e-mail is a security-relevant identity attribute in two places (login and invite-only enrollment) while remaining self-editable without verification.

## 3. Confirmed findings

| Severity | Title | Boundary crossed | Observed result (source-verified) |
|---|---|---|---|
| **high** | Teacher reads other accounts' TOTP MFA seeds from the audit log | TEACHER → ADMIN/other users' authentication material | `GET /api/audit-logs` returns `before/after` snapshots containing plaintext `mfaSecret` |
| **medium** | Public `GET /api/branding` returns webhook URLs and HMAC secrets | anonymous → operational configuration | `branding.webhooks[].secret` returned unmasked, while `/api/webhooks` masks it |
| **medium** | Any signed-in student receives everyone's proctoring traffic on `/ws/proctor` | STUDENT → other candidates' live exam activity | broadcasts go to `app.websocketServer.clients` with no role/exam filter |
| **medium** | Unverified e-mail change claims an invite-only allowlist identity | STUDENT → another student's invite-only exam access | `PATCH /api/profile` rewrites `email`; enrollment authorizes by e-mail match |
| **low** | `GET/PATCH /api/profile` return the account's password hash and TOTP seed | server → the owner's browser | raw Prisma `User` row returned, unlike `publicUser()` |
| **low** | Teacher can attach their exam to another teacher's group | TEACHER → another teacher's roster/access list | `examRoutes` checks `groupId` existence only; the group API checks ownership |

### 3.1 Any teacher can read other accounts' TOTP MFA seeds — high

- **Where:** entry `backend/src/routes/auditRoutes.js:35` (`requireTeacherOrAdmin()`), propagation `backend/src/routes/auditRoutes.js:22-23`, `backend/src/utils/audit.js:3` and `:24-25`, sink `backend/src/routes/userRoutes.js:275` (`after: user`) and `:354` (`before: existing`).
- **Lower-trust principal:** any approved TEACHER. **Affected resource:** `mfaSecret` (and last-login IP / user agent) of every account an administrator has updated, approved, disabled or deleted.
- **Reproduction:** sign in as TEACHER; `GET /api/audit-logs?action=USER_UPDATED&limit=500`; read `logs[].after.mfaSecret`. `passwordHash` in the same object is `[REDACTED]`, `mfaSecret` is not, because `SECRET_KEYS` matches only `password`, `passwordHash`, `token`, `rawToken`, `sessionSecret`.
- **Why it matters:** `verifyTotp` (`backend/src/utils/security.js:47`) accepts a code from that seed, so the second factor of any MFA-protected account — including ADMIN/SUPER_ADMIN — is fully defeated for anyone who also has or obtains the password. **Condition:** the target must have MFA enabled and must appear in an audit row with a snapshot.
- **Priority:** highest in this set — it is the only path that converts a lower staff role into another principal's authenticated access.
- **Smallest fix:** redact every secret-bearing key (at minimum any `*secret*`), stop passing whole `User` models into `audit()`, and gate `GET /api/audit-logs` behind `requireAdmin()`.

### 3.2 Public branding payload leaks webhook secrets — medium

- **Where:** entry `backend/src/routes/brandingRoutes.js:176` (no `preHandler`), propagation `:145` (`...settings`), storage `backend/src/routes/webhookRoutes.js:135` and `:138`, contrast `:118` (masks the secret).
- **Reproduction:** `GET /api/branding` with no cookies; read `branding.webhooks[].url` and `.secret`.
- **Impact:** anonymous disclosure of webhook endpoints and HMAC signing keys. Forged payloads can be posted to `POST /api/webhooks/incoming`; verified events only append an audit row, so blast radius is limited.
- **Smallest fix:** build the public branding response from an explicit allowlist of presentational fields (drop `webhooks` and anything operational).

### 3.3 Student WebSocket receives other candidates' proctoring traffic — medium

- **Where:** entry `backend/src/websocket/proctorSocket.js:26`, propagation `:35` (auth happens only on message; the role check at `:45` governs sending, not receiving), broadcast `backend/src/routes/proctorRoutes.js:124` and `:180` (`app.websocketServer?.clients?.forEach`). Contrast: `:186` scopes the HTTP feed by `createdById`.
- **Reproduction:** open `wss://<backend>/ws/proctor` from the portal origin with a student `ba_session`, send one heartbeat for your own attempt, then read incoming `proctor:heartbeat` / `proctor:event` frames.
- **Impact:** a candidate can watch other candidates' attempt ids, progress metadata and violation reasons during a live exam.
- **Smallest fix:** store the authenticated role (and owned exam ids) on each socket and deliver broadcasts only to authorized staff sockets.

### 3.4 Unverified e-mail change claims an invite-only identity — medium

- **Where:** entry `backend/src/routes/profileRoutes.js:45`, propagation `:48` (`assertGmailEmail` format check only), consumption `backend/src/routes/groupRoutes.js:169` and `:412`, sink `backend/src/utils/examAccess.js:13`.
- **Reproduction:** register with your own Gmail, `PATCH /api/profile` setting `email` to an allowlisted address that has no account yet, then `GET /api/groups/mine`.
- **Impact:** an ACTIVE `GroupEnrollment` is auto-created for those invite-only groups, exposing their exams; the identity on subsequent audit rows is also rewritten.
- **Condition:** a teacher must already have allowlisted that unregistered address.
- **Smallest fix:** require a verification code for the new address plus the current password before persisting an e-mail change.

### 3.5 Profile responses return the password hash and TOTP seed — low

- **Where:** `backend/src/routes/profileRoutes.js:37` and `:91` return the full Prisma `User`; the auth routes use `publicUser()` (`backend/src/routes/authRoutes.js:61`) as the safe precedent.
- **Reproduction:** `GET /api/profile` while signed in; `user.passwordHash` and `user.mfaSecret` are present.
- **Impact:** self-scoped credential disclosure to any script on the authenticated origin. **Smallest fix:** project an explicit profile shape.

### 3.6 Teacher can attach their exam to a foreign group — low

- **Where:** `backend/src/routes/examRoutes.js:102/:108-110` (create) and `:169-171` (patch) check existence only; the sibling `backend/src/routes/groupRoutes.js:304` enforces group **and** exam ownership.
- **Reproduction:** as TEACHER, `POST /api/exams` (or `PATCH /api/exams/:id`) with another teacher's `groupId`.
- **Impact:** the exam is injected into a roster the caller does not own and becomes visible to that group's students. **Smallest fix:** apply the group-ownership predicate whenever `groupId` is set.

## 4. Coverage summary (from `coverage-ledger.json`)

- Units: **16**. `candidate`: 9 (each linked to a final record). `covered`: 7 with no violating path.
- Covered without violation: attempt answer writes, question authoring, admin user creation, webhook egress SSRF controls, login/MFA, group join/approval, health endpoint.
- Not covered / out of scope: frontend DOM logic, generated HTML, `backend/.infra`, CI workflow contents (`.github/workflows/backend-checks.yml` inspected only as a path), deployment topology.
- Unvalidated: 1 (`ratelimit/req-ip-keyed-on-x-forwarded-for`), retained as a lead, **not** a finding.
- Critic pass: no separate coverage critic agent was launched (single-agent standard run); the ledger was re-validated by `validate-coverage-ledger.cjs` (PASS) and `findings.json` by `validate-findings.cjs` (PASS).
- Rejected candidates are listed only to prevent a future run from re-reporting them (`csrf/branding-and-logout-exempt`: production `SameSite=strict` + `COOKIE_SECURE` is enforced at startup; `exam/untimed-attempt-outside-schedule-window`: untimed exams are a first-class product mode).

## 5. Needs validation (leads, not findings)

| Lead | Trace | Exact blocker | Local next step | Owner-observed check |
|---|---|---|---|---|
| Rate limits keyed on a client-chosen address | `backend/src/app.js:40` `trustProxy` from `NODE_ENV`; `:94` `keyGenerator: req.ip`; `backend/src/routes/authRoutes.js` login key | Whether the API port is directly reachable, and whether the proxy overwrites `X-Forwarded-For` | Run the backend with proxy trust enabled in an isolated loopback namespace and vary `X-Forwarded-For` per request to see whether the login threshold is ever reached | Confirm from the deployment runbook whether the container port is published (e.g. `docker-compose.yml`) and whether the proxy overwrites the header |

## 6. Hardening notes and positive patterns

- **Positive:** CSRF token is an HMAC of the session token (unforgeable, not a double-submit cookie); session tokens stored only as SHA-256 hashes; revocation on password change, status change, reset and force-logout; `verifyPassword` on Argon2id; TOTP verification with constant-time compare; webhook egress rejects credentials, non-HTTPS and private/link-local/IPv4-mapped ranges with DNS pinning; `studentQuestionShape` strips answer keys, tolerances and remark fields from in-progress exams; review is gated on a terminal attempt **and** `reviewEnabled` **and** enrollment.
- **Notes (not findings):** `GET /api/users` gives any TEACHER every account's e-mail and last-login IP — likely intended for the staff management screen, but it widens the audience for the audit-log issue; `SUPER_ADMIN` currently has no privilege distinct from `ADMIN`, so the top role can be disabled by an `ADMIN`; `deliverWebhook` is exported but never called, so configured webhooks never fire (functional gap, not security); `verifyWebhookSignature` throws `RangeError` on a length-mismatched signature instead of returning false (500 instead of 403, no bypass); saving branding silently drops the stored `webhooks` array because `brandSchema` strips unknown keys (data loss, not a boundary violation); the frontend keeps no token in `localStorage` (HttpOnly cookies only).

## 7. What this run did not do

No HTTP request, database query, migration, webhook delivery, or WebSocket connection was made against the application, and no target source was modified. The recommended fixes are described in `FINDINGS-DETAIL.md`; nothing was applied.

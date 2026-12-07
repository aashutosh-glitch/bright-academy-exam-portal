# Architecture summary — Bright Academy examination portal

## Product and principals

A high-stakes exam portal. Static browser frontend (`index.html`, `admin.html`, `student.html` built from `html-src/`) talks to a Fastify + Prisma + Postgres/Redis API in `backend/`. Principals, lowest trust first: unauthenticated visitor, self-registered STUDENT (Gmail-only, email-verified before activation), approved TEACHER, ADMIN, SUPER_ADMIN. Ordinary trust-sensitive actions: taking a timed exam and autosaving answers, proctoring live attempts, authoring exams/questions, managing users, access groups and branding.

## Comparable baseline

Exam platforms of this class (server-authoritative timers, proctoring dashboards, role-scoped authoring) treat exam content, other candidates' activity, audit trails, and second-factor material as segregated per role. Where a comparable shares a defect pattern it calibrates effort, never dismissal.

## Stack and source-visible deployment paths

Node >= 20, Fastify 5 (`@fastify/cookie`, `cors`, `helmet`, `rate-limit`, `websocket`), Prisma 5 / PostgreSQL, ioredis, argon2id, nodemailer (Gmail SMTP), zod v3 validation. Frontend API base from `js/frontend-config.js`: localhost:4000 locally, `bright-academy-exam-backend.onrender.com` otherwise. Static pages served by `server.js` (zero-dependency) or `python3 -m http.server`. `backend/Dockerfile` + `docker-compose.yml` + `docs/DEPLOYMENT.md` describe production. Deployment controls (TLS termination, proxy topology, Redis/Postgres exposure) are not in source.

## Entry surfaces and important paths

- `backend/src/app.js`: helmet/CSP, CORS allowlist, signed cookie, global rate limit keyed on `req.ip`, `preHandler` chain `attachUser` -> `validateCsrf`, then all route modules.
- `backend/src/middleware/auth.js`: session-cookie -> `getSessionUser`; `requireAuth`, `requireRole`, `requireTeacherOrAdmin`, `requireAdmin`, `requireSuperAdmin`.
- `backend/src/middleware/csrf.js`: HMAC(sessionSecret, rawSession) token; exempt list includes `/api/auth/*` bootstrap paths, `/api/branding`, `/api/health`.
- Auth: `routes/authRoutes.js` (register/verify/resend/login/MFA/CSRF/logout), `services/sessionService.js` (hashed session tokens, TTL, revoke), `utils/totp.js`, `services/emailService.js`.
- Exam lifecycle: `routes/examRoutes.js`, `examFolderRoutes.js`, `groupRoutes.js`, `questionRoutes.js`, `attemptRoutes.js`, `reviewRoutes.js`, `proctorRoutes.js`, `websocket/proctorSocket.js`, `services/attemptService.js`, `gradingService.js`, `utils/examAccess.js`, `utils/studentQuestionShape.js`.
- Administration: `routes/userRoutes.js`, `auditRoutes.js`, `brandingRoutes.js`, `webhookRoutes.js`, `profileRoutes.js`, `healthRoutes.js`.
- Audit persistence: `utils/audit.js` (redaction then `AuditLog` row).

## Trust boundaries and the strongest source-visible control on each

| Boundary | Control in source |
|---|---|
| anonymous -> API | session cookie required per route; CSRF token on unsafe methods with a session |
| anonymous -> branding/config | deliberate: `GET /api/branding` is public so the login page can theme itself |
| STUDENT -> own attempt only | `attempt.userId === request.auth.user.id` in every attempt and proctor route; server-authoritative `serverEndAt` |
| STUDENT -> other candidates | none on the `/ws/proctor` receive path: only the *message* handler checks role |
| STUDENT -> exam content | `studentQuestionShape` strips `correctKeys`, answers, tolerances; review gated on terminal attempt + `reviewEnabled` |
| STUDENT -> group access | enrollment `ACTIVE` required, or access code + allowlisted Gmail |
| TEACHER -> only own exams/folders | `assertTeacherOwnsExam`, `assertGroupOwner`, `assertOwner` |
| TEACHER -> other teachers' groups | absent in `examRoutes.js` when attaching an exam (`groupId` existence only) |
| TEACHER -> audit/administration | `requireAdmin` on user mutations and sections except section CRUD; `GET /api/audit-logs` is teacher-readable |
| webhook egress | HTTPS-only, credential-free, DNS resolved and checked against a blocklist, address pinned |
| secrets in logs | `audit.js` redacts keys containing password/token/sessionSecret (not `mfaSecret`) |

## Repository-relative starting paths

`backend/src/app.js`, `backend/src/middleware/{auth,csrf}.js`, `backend/src/utils/{audit,security,examAccess,studentQuestionShape,emailPolicy}.js`, `backend/src/routes/*.js`, `backend/src/services/*.js`, `backend/src/websocket/proctorSocket.js`, `server.js`, `js/api/{http,client}.js`.

## Prior coverage, changed source, gaps

No prior security-audit ledger exists for this repository (only architecture/performance reviews in `audits/`). The worktree is dirty relative to `8b350e3`; modified files were read as current source. `backend/.infra/` (vendored Postgres/Redis binaries) and `backend/node_modules/` are out of scope for source review.

## Companion selection

- `WEB-PROTOCOL-AND-AUTH.md`: session cookies, CSRF, CORS, rate limits, session lifecycle — yes.
- `PROTOCOLS-RPC-AND-MESSAGING.md`: the `/ws/proctor` WebSocket surface — yes.
- `DATA-ISOLATION-AND-LIFECYCLE.md`: per-student/per-teacher data separation, audit retention, deleted-user snapshots — yes.
- `SUPPLY-CHAIN-AND-RELEASE.md`: dependency and CI surface (`backend/package-lock.json`, `.github/workflows/backend-checks.yml`) — yes.
- Excluded: `MEMORY-SAFETY-AND-BINARY.md` (no native parsing in scope; the bundled DB runtime is not target code), `AI-AND-LLM.md` (no model surface), `CLIENT-SIDE.md` (static pages only build DOM, no privileged client-side trust decisions), `CLOUD-AND-DEPLOYMENT.md` (no IaC in source), `DESKTOP-MOBILE-AND-LOCAL-IPC.md` (no desktop/mobile client).

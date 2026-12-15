# Bright Academy Exam Backend

Production-oriented backend foundation for the examination portal.

## Stack

- Node.js 20+
- Fastify
- PostgreSQL
- Prisma
- Redis
- Argon2id password hashing
- HTTP-only cookie sessions
- WebSocket live proctor channel

## Local Setup

```bash
cd backend
cp .env.example .env  # First-time setup
docker compose up -d postgres
npm ci
npm run prisma:deploy
npm run seed          # First-time local fixtures
npm run dev
```

API health check:

```bash
npm run healthcheck
```

Development and test use in-memory Redis substitutes. Production connects to Redis before it starts listening. For a frontend on a custom port, add its origin to `FRONTEND_ORIGINS` in `.env`.

## Production Deployment

Production artifacts:

- `Dockerfile`
- `deploy/docker-compose.production.yml`
- `.env.production.example`
- `docs/DEPLOYMENT.md`
- `scripts/healthcheck.sh`
- `scripts/backup-db.sh`
- `scripts/restore-db.sh`

See the [deployment runbook](docs/DEPLOYMENT.md) for setup and staging checks.

Validate production env before deploying:

```bash
DOTENV_CONFIG_PATH=.env.production npm run validate:prod-env
```

## Load Testing

The [deployment runbook](docs/DEPLOYMENT.md#9-500-user-readiness-test) describes the disposable staging database and API configuration. The runner models a full exam, verifies submissions and final answers, then cleans up its fixtures.

Small smoke run:

```bash
LOAD_TEST_DATABASE_URL="$STAGING_TEST_DATABASE_URL" LOAD_TEST_USERS=6 LOAD_TEST_LOGIN_WAVE_MS=3000 LOAD_TEST_ACTIVE_MS=12000 npm run load:test
```

Full 500-user run:

```bash
LOAD_TEST_DATABASE_URL="$STAGING_TEST_DATABASE_URL" LOAD_TEST_USERS=500 npm run load:test
```

Useful options:

- `LOAD_TEST_USERS`: concurrent synthetic students, default `500`
- `LOAD_TEST_API_BASE`: loopback URL ending in `/api`, default `http://127.0.0.1:4000/api`
- `LOAD_TEST_ORIGIN`: origin allowed by the staging API, default `https://load-test.invalid`

For high-concurrency local tests, raise the rate-limit environment variables before starting the backend too, otherwise the security limits will correctly throttle the run.

## Security Checks

Run the route permission and ownership smoke test against the local API:

```bash
npm run security:check
```

The script creates temporary users and an exam, verifies unauthenticated, student, teacher, CSRF, and cross-student attempt access rules, then removes its temporary data.

Run the grading and submission integrity smoke test:

```bash
npm run integrity:check
```

The integrity check verifies server-side scoring, submission hashes, locked submitted attempts, invalid option rejection, and that active exam responses do not expose correct answers or teacher remarks.

## Playwright browser tests

The E2E suite starts the local static frontend and backend. It creates temporary users and a published exam in a dedicated PostgreSQL database, then removes those records afterward. The database name must end in `_test` or `_e2e`; the runner refuses other database names.

```bash
createdb bright_academy_e2e
cd backend
npm ci
npx playwright install chromium
DATABASE_URL=postgresql://USER:PASSWORD@127.0.0.1:5432/bright_academy_e2e npm run prisma:deploy
E2E_DATABASE_URL=postgresql://USER:PASSWORD@127.0.0.1:5432/bright_academy_e2e npm run test:e2e
```

`E2E_BASE_URL` can point to another local frontend origin; default is `http://127.0.0.1:8790`. Stop any existing server on ports 8790 and 4000 before running, because the suite starts its own servers. The backend runs with `NODE_ENV=test`, so Redis is not required. Playwright saves screenshots on failure and traces/videos on retries under `test-results/`.

Coverage includes login and authenticator setup, role guards, exam timing and submission, authoring and the embedded teacher preview, folder access, proctoring, and the login-block reset API. Google sign-in, external integrations, and staging load have separate verification needs.

## Main API Areas

- `POST /api/auth/register`
- `POST /api/auth/login`
- `POST /api/auth/logout`
- `GET /api/auth/me`
- `GET/PATCH /api/profile`
- `GET/POST /api/exams`
- `PATCH/DELETE /api/exams/:id`
- `POST /api/exams/:id/publish`
- `GET/POST /api/exams/:examId/questions`
- `PATCH/DELETE /api/questions/:id`
- `POST /api/exams/:examId/start`
- `PATCH /api/attempts/:attemptId/answers`
- `POST /api/attempts/:attemptId/submit`
- `GET /api/exams/:examId/review`
- `PATCH /api/exams/:examId/review-settings`
- `POST /api/attempts/:attemptId/proctor-events`
- `GET /api/exams/:examId/proctor-feed`
- `WS /ws/proctor`

## Notes

The frontend now uses the backend API for authentication, exams, attempts, reviews, audit logs, and live proctor presence. Keep seed credentials temporary: use them only for first bootstrap, then rotate or replace those users from the admin portal.

Bootstrap the first staff account with `npm run seed` and the intended owner's `SEED_ADMIN_EMAIL`. The first seeded staff account becomes `SUPER_ADMIN`. A teacher applying through Create ID verifies Gmail ownership before their request enters the approval queue. Staff configure their authenticator after account creation.

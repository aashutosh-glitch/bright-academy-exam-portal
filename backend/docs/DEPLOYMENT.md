# Bright Academy Deployment Runbook

This runbook uses a single always-on server for the API, PostgreSQL, and Redis. Validate the 500-student target on the actual deployment size before scheduling an exam. Use always-on compute and persistent datastores for live exams.

## 1. Production Topology

- Browser frontend: static files served by Nginx/Caddy over HTTPS.
- Backend API: Node/Fastify container on localhost port `4000`, private to the server and reverse-proxied.
- PostgreSQL 16: persistent volume, daily backups.
- Redis 7: rate-limit counters and short-lived proctor presence. PostgreSQL stores sessions, attempts, and durable proctor events.
- TLS: Nginx/Caddy/Cloudflare in front of both frontend and API.

Use `https://exam.brightacademy.edu.np` for the portal and reverse-proxy `/api/`, `/health`, and `/ws/proctor` on that host. The frontend derives its production API URL from the current origin.

## 2. Server Prerequisites

Install:

- Docker and Docker Compose plugin
- Git
- `curl`
- Optional but recommended: `ufw`, `fail2ban`, server monitoring agent

Firewall:

- Allow `22/tcp` from trusted admin IPs only.
- Allow `80/tcp` and `443/tcp`.
- Do not expose PostgreSQL `5432` or Redis `6379` publicly.

## 3. Configure Environment

Copy the template:

```bash
cd backend
cp .env.production.example .env.production
```

Edit `.env.production`:

- Use a generated `SESSION_SECRET` with at least 32 random characters.
- Set `COOKIE_SECURE=true`.
- Set `FRONTEND_ORIGINS=https://exam.brightacademy.edu.np`.
- Set `DATABASE_URL` to the production PostgreSQL URL.
- Set `REDIS_URL` to the production Redis URL.
- Set `GMAIL_USER` and `GMAIL_APP_PASSWORD` for Gmail SMTP. Create an app password on the sender Google account; do not use its normal password or commit the app password.
- Set `SEED_ADMIN_PASSWORD` and `SEED_STUDENT_PASSWORD` for initial bootstrap, then remove the seed settings from the runtime environment and rotate the passwords.
- Set `SEED_ADMIN_EMAIL` to the intended owner's address. The deployment seed makes the first staff account a super-admin. Later seeded staff default to admin, and regular teacher requests enter the approval queue only after Gmail verification. School-wide branding and webhook management require the super-admin role.
- Set a stable `TOTP_ENCRYPTION_KEY` to 64 random hex characters before the first deployment of encrypted TOTP. If omitted, the application derives the encryption key from `SESSION_SECRET`. Keep the key material outside database and Redis backups. Run `npm run mfa:encrypt-legacy` against the intended database after deploying. Successful sign-ins also encrypt that account's legacy seed. Plan a re-encryption before rotating the key used by existing ciphertexts.
- Send incoming webhook events as JSON to `POST /api/webhooks/incoming` with `event`, an ISO UTC `timestamp`, a UUID `deliveryId`, and any `data`. Send the event in `X-Webhook-Event` and `sha256=<hex HMAC>` in `X-Webhook-Signature`. Sign the compact JSON serialization with the configured secret and send that same serialization as the body. Deliveries outside the five-minute window are rejected. A repeated delivery ID is recorded once per webhook.

For `deploy/docker-compose.production.yml`, export database container secrets before starting:

```bash
export POSTGRES_PASSWORD='replace-with-strong-db-password'
export POSTGRES_USER='bright_exam'
export POSTGRES_DB='bright_exam'
```

## 4. First Deploy

```bash
cd backend
docker compose -f deploy/docker-compose.production.yml --env-file .env.production up -d --build postgres redis
docker compose -f deploy/docker-compose.production.yml --env-file .env.production run --rm app npx prisma migrate deploy
docker compose -f deploy/docker-compose.production.yml --env-file .env.production run --rm app npm run seed
docker compose -f deploy/docker-compose.production.yml --env-file .env.production up -d --build app
```

Verify:

```bash
HEALTHCHECK_URL=https://exam.brightacademy.edu.np/health npm run healthcheck
```

## 5. Reverse Proxy / HTTPS

Terminate TLS at Nginx, Caddy, Cloudflare Tunnel, or your platform load balancer.

Proxy rules:

- `/api/*` -> backend `http://127.0.0.1:4000`
- `/health` -> backend `http://127.0.0.1:4000/health`
- `/ws/proctor` -> backend WebSocket endpoint
- static frontend files -> a separate document root with `index.html`, `admin.html`, `student.html`, `paper-preview.html`, `examination-policy.html`, `css/`, `js/`, public logos, and `robots.txt`

If the static frontend host sets a Content Security Policy, allow `https://drive.google.com` in its `frame-src` directive for review playback and the question editor preview. Share each Drive file with the intended students as Viewers and confirm playback from a student account before enabling review. Portal review permissions control when the portal returns the link. Drive controls access to the video itself. For existing inline videos, upload a replacement to Drive and save its link in the question editor.

The Node static server and Nginx example allow `admin.html` to load a same-origin frame. Only `paper-preview.html` accepts same-origin framing, with `frame-ancestors 'self'` and `X-Frame-Options: SAMEORIGIN`. The preview iframe stays sandboxed, and the other portal pages and API retain `DENY`. If a proxy or CDN supplies headers, apply the same path-specific policy and check that it sends no conflicting framing header. Check **Preview as student** from the Question Bank on the deployed host. [Framing directives](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/frame-ancestors)

Set HSTS at the HTTPS edge. If the frontend and API use different origins, set `PORTAL_API_ORIGIN` for the Node static server to the exact API origin, without a trailing slash. The static server reports stricter script-policy violations while existing inline controls are migrated.

Use the [Nginx example](../deploy/nginx-portal.conf.example) for a single TLS ingress on the same host. Put the maps in the `http` context and the locations in the portal's virtual host. Run `nginx -t` before reloading. Keep Fastify published only to loopback or a private network restricted to the ingress addresses. The firewall and cloud security group should expose HTTPS through ingress and deny direct access to port 4000, PostgreSQL, and Redis.

Set `TRUSTED_PROXIES` (the setting that controls Fastify `trustProxy`) to the exact source addresses or smallest dedicated CIDRs of the controlled proxies that directly reach the API. For a loopback listener use `127.0.0.1` if that is the address Fastify actually sees. A container bridge can present a different peer address. The example replaces forwarding headers with values derived from the observed connection. When adding a CDN, restrict the origin to its approved peers and use authenticated or edge-verified client IP metadata before writing the canonical header. Preserve only a verified chain of known hops.

Leave `COOKIE_DOMAIN` empty for a host-only cookie. Serve the portal and `/api/` from one HTTPS hostname by default. On an intentional split, target the API explicitly in `js/frontend-config.js` and list the frontend origin in `FRONTEND_ORIGINS`. The API can usually still issue a host-only cookie. Use a parent domain only if a same-site deployment explicitly requires sharing across trusted subdomains. Keep `Secure`, `HttpOnly`, strict SameSite, and server-side CSRF checks in place.

Start with `CSP_MODE=report-only` and configure the matching Report-Only policy on the static host. This variable applies to the Fastify API, so the static host needs its own header. Review policy violations and verify sign-in, exam controls, uploads, and Drive preview on staging before switching the API to `CSP_MODE=enforce` and enforcing the static policy. Review inline event handlers before enforcing a strict script directive on the static pages.

`PROCTOR_MAX_VIOLATIONS` is fixed at process startup and defaults to 3. Use the same value on every replica. Roll out threshold changes between exam sessions.

Apply the folder invitation migration before deploying. Existing student accounts with an active status continue signing in. Students who began verification before this release should restart registration to obtain a browser-bound verification challenge.

## 6. Routine Deploy

```bash
git pull
cd backend
docker compose -f deploy/docker-compose.production.yml --env-file .env.production build app
docker compose -f deploy/docker-compose.production.yml --env-file .env.production run --rm app npx prisma migrate deploy
docker compose -f deploy/docker-compose.production.yml --env-file .env.production up -d app
npm run healthcheck
```

If health fails, roll back to the previous image or previous Git revision, then rerun `up -d app`.

## 7. Backups

Daily PostgreSQL backup:

```bash
cd backend
DATABASE_URL='postgresql://USER:PASSWORD@HOST:5432/bright_exam?schema=public' npm run backup:db
```

The backup and restore scripts accept the production template's Prisma URL. They remove `schema`, `connection_limit`, and `pool_timeout` for the PostgreSQL client and retain options such as `sslmode`. If client tools are missing from `PATH`, set `PG_DUMP_BIN` or `PG_RESTORE_BIN` to the full tool path. [PostgreSQL connection URI options](https://www.postgresql.org/docs/current/libpq-connect.html#LIBPQ-CONNSTRING)

Default retention is 14 days. Change with:

```bash
BACKUP_KEEP_DAYS=30 npm run backup:db
```

Run restore drills against a separate database. The restore command replaces objects in its target database.

```bash
DATABASE_URL='postgresql://USER:PASSWORD@HOST:5432/bright_exam_restore_test?schema=public' npm run restore:db -- ./deploy/backups/bright_exam_YYYYMMDDTHHMMSSZ.dump
```

Store at least one encrypted copy off-server.

## 8. Monitoring

Minimum alerts:

- `/health` returns `ok: false` for 2 consecutive checks. In production both PostgreSQL and Redis must answer the probe.
- CPU above 80% for 5 minutes.
- Memory above 85%.
- Disk above 80%.
- PostgreSQL unavailable.
- Redis unavailable.
- Error rate spike in API logs.
- Backup job missing for 24 hours.

Useful commands:

```bash
docker compose -f deploy/docker-compose.production.yml logs -f app
docker compose -f deploy/docker-compose.production.yml ps
docker stats
```

## 9. 500-User Readiness Test

### Production limits and presence

- Set `TRUSTED_PROXIES` to the addresses or CIDRs of your actual reverse proxy. The default trusts no proxy headers. Keep the API private behind the proxy and verify that it overwrites untrusted forwarding headers.
- `LOGIN_IP_RATE_LIMIT_PER_MINUTE=600` gives a shared campus network room for a login wave. `MAX_LOGIN_ATTEMPTS_PER_15_MIN=8` limits failed and in-flight authentication attempts per normalized account across networks. Valid sign-ins release their attempt slot. The lower `AUTH_RATE_LIMIT_PER_MINUTE` continues to govern registration and verification.
- `SHARED_IP_RATE_LIMIT_PER_MINUTE=6000` is the raw API flood ceiling before authentication. Authenticated saves, starts, submissions, and heartbeats use their route limits per signed-in user. Validate the shared ceiling with the busiest expected campus network.
- Students send routine heartbeats roughly every 15 seconds with jitter. `PROCTOR_HEARTBEAT_TTL_SECONDS=60` controls Redis presence expiry. The proctor feed reads presence in one batch and falls back to the persisted attempt timestamp. Starts, saves, violations, and submissions still write durable state in PostgreSQL.
- Budget the PostgreSQL pool across all API processes. With `connection_limit=20`, each process can use up to 20 connections. Leave room for migrations, maintenance, and other clients under the server's usable connection limit.
- Production requires an explicit `REDIS_URL` and HTTPS frontend origins. Transient dependency failures on exam requests return a retryable `503`. Configure alerts on Redis latency and evictions so missing presence can be distinguished from disconnected students.

### Run the exam lifecycle

Use an **isolated staging instance** with the same API, PostgreSQL, and Redis sizing as production. Run from the staging host against its loopback API. Configure `TRUSTED_PROXIES=127.0.0.1` on that isolated API so the generator can model campus networks. Use a new database ending in `_loadtest`, apply the migrations, and point both the staging API and the generator at that database. Set `LOAD_TEST_ORIGIN` to an origin allowed by the staging API. The script creates synthetic accounts and a paper, audits the database before cleanup, and removes those fixtures. It accepts only a loopback API and requires an explicit test database URL.

```bash
cd backend
LOAD_TEST_DATABASE_URL="$STAGING_TEST_DATABASE_URL" \
LOAD_TEST_API_BASE=http://127.0.0.1:4000/api \
LOAD_TEST_ORIGIN=https://load-test.invalid \
LOAD_TEST_CAMPUS_IPS=1 LOAD_TEST_FAULT_SCENARIO=1 \
LOAD_TEST_IMAGE_FILE=../logo.png \
LOAD_TEST_USERS=500 npm run load:test
```

The scenario signs students in over 60 seconds, keeps them active with repeated saves and heartbeats while five staff accounts poll Live Proctor, and schedules final saves plus submissions in the last 15 seconds. Every tenth student sends a duplicate submission. `LOAD_TEST_QUESTIONS` defaults to 40. The optional PNG is embedded in three questions. Use an image representative of your exam papers. Fault mode adds proctor violations, replays every tenth event, and records recoveries from HTTP 503. To exercise recovery, pause Redis briefly during the active phase on the isolated stack and check that readiness recovers and all attempts reconcile.

- `failureCount = 0`, no unexpected `429` or `5xx` responses, and all 500 attempts graded once with the final answers intact
- login p95 under 1000 ms
- start/autosave/submit p95 under 500 ms
- review p99, database CPU and disk I/O, Redis latency, and load-generator CPU during the run

## 10. Incident Actions

If students cannot log in:

1. Check `/health`.
2. Check Redis availability.
3. Check auth route rate limits and login failure audit logs.
4. Temporarily reduce concurrency by staggering exam start times.

If submissions are slow:

1. Check PostgreSQL CPU/IO.
2. Check API logs for slow routes.
3. Confirm Redis is healthy.
4. Keep the API running; attempts are server-timed and duplicate submit is idempotent.

If the server must restart during an exam:

1. Restart app only, not PostgreSQL.
2. Students can refresh and resume active attempts if server time remains open.
3. Expired attempts auto-submit on the next attempt/proctor/list action.

# Bright Academy Deployment Runbook

This runbook targets a single VPS/cloud VM that can comfortably support the first 500 concurrent exam users with PostgreSQL, Redis, and the Node API on the same private host. For larger traffic, move PostgreSQL and Redis to managed services first.

## 1. Production Topology

- Browser frontend: static files served by Nginx/Caddy over HTTPS.
- Backend API: Node/Fastify container on localhost port `4000`, private to the server and reverse-proxied.
- PostgreSQL 16: persistent volume, daily backups.
- Redis 7: append-only persistence for sessions/rate limits/proctor fanout.
- TLS: Nginx/Caddy/Cloudflare in front of both frontend and API.

Recommended domains:

- Frontend: `https://exam.brightacademy.edu.np`
- API: `https://api.exam.brightacademy.edu.np`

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
- Set seed passwords only for initial bootstrap, then rotate them.
- Provision the initial administrator with the deployment seed. Public teacher requests always require approval by an existing administrator.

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
curl -fsS https://api.exam.brightacademy.edu.np/health
```

## 5. Reverse Proxy / HTTPS

Terminate TLS at Nginx, Caddy, Cloudflare Tunnel, or your platform load balancer.

Proxy rules:

- `/api/*` -> backend `http://127.0.0.1:4000`
- `/health` -> backend `http://127.0.0.1:4000/health`
- `/ws/proctor` -> backend WebSocket endpoint
- static frontend files -> a separate document root with only the three portal HTML pages, `paper-preview.html`, `css/`, `js/`, public logos and `robots.txt`

Required proxy headers:

- `Host`
- `X-Forwarded-For`
- `X-Forwarded-Proto`

Set `TRUSTED_PROXIES` to the IP addresses or narrow CIDRs of the controlled proxies that can reach the API. The public edge must replace client-supplied forwarding headers before adding its own. Omit `TRUSTED_PROXIES` when clients connect directly to the API.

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

The backup and restore scripts accept Prisma-style URLs with `?schema=public`. If PostgreSQL client tools are not on `PATH`, set `PG_DUMP_BIN` or `PG_RESTORE_BIN` to the full tool path.

Default retention is 14 days. Change with:

```bash
BACKUP_KEEP_DAYS=30 npm run backup:db
```

Restore drill:

```bash
DATABASE_URL='postgresql://USER:PASSWORD@HOST:5432/bright_exam?schema=public' npm run restore:db -- ./deploy/backups/bright_exam_YYYYMMDDTHHMMSSZ.dump
```

Store at least one encrypted copy off-server.

## 8. Monitoring

Minimum alerts:

- `/health` fails for 2 consecutive checks.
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

Before a real exam window, run:

```bash
cd backend
LOAD_TEST_USERS=500 LOAD_TEST_CONCURRENCY=75 GLOBAL_RATE_LIMIT_PER_MINUTE=5000 AUTH_RATE_LIMIT_PER_MINUTE=1000 npm run load:test
```

Pass criteria:

- `failures = 0`
- login p95 under 1000 ms
- start/autosave/submit p95 under 500 ms
- database CPU and disk IO remain stable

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

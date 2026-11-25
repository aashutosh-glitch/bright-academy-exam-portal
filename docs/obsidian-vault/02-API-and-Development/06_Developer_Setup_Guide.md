---
title: Developer Setup Guide
tags: [setup, local-development, postgresql, prisma, installation]
date_created: 2026-11-01
---

# Developer Setup Guide

## Requirements

- Node.js 20 or later (`backend/package.json`).
- PostgreSQL for application data.
- Redis is optional for local development; selected throttling/state helpers use an in-memory fallback. Redis is required in production.

## Local Backend

From the repository root:

```bash
cd backend
npm install
cp .env.example .env
```

Set `DATABASE_URL` to a local PostgreSQL database and provide a `SESSION_SECRET`. Local defaults in `.env.example` use `HOST=127.0.0.1`, `PORT=4000`, `NODE_ENV=development`, and `COOKIE_SECURE=false`.

Start PostgreSQL and apply migrations:

```bash
npm run db:start
npm run prisma:deploy
```

Seed accounts only if the configured seed credentials are appropriate for the local environment:

```bash
npm run seed
```

Start the API:

```bash
npm run dev
```

The API listens at `http://127.0.0.1:4000`; health check is `http://127.0.0.1:4000/health`.

## Frontend

Serve the repository root with a static web server, for example:

```bash
python3 -m http.server 8790
```

The frontend API base is configured in `js/frontend-config.js`. Set the local origin in `FRONTEND_ORIGINS` when using a different port.

## Useful Checks

```bash
npm run lint
npm run security:check
npm run integrity:check
```

`security:check` uses the configured database and a running API; it creates and cleans up test records. See [[Known_Issues_And_Bugs]] and `backend/docs/DEPLOYMENT.md` for production verification.

## Related Documents

- [[01_System_Overview]]
- [[03_Database_Schema]]
- [[05_API_Endpoints]]
- [[Known_Issues_And_Bugs]]

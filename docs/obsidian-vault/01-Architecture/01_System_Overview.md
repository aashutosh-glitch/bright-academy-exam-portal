---
title: System Overview
tags: [architecture, system, overview, bright-academy]
date_created: 2026-11-01
status: pre-deployment
---

# System Overview

Bright Academy is a browser-based exam portal for managing users, exams, student attempts, grading, groups, and proctoring. The feature work for the first deployment is in place; production readiness still depends on environment-specific security, load, and recovery checks.

## Architecture

```text
Browser (HTML, CSS, vanilla JavaScript)
  ├── HTTPS REST API / WebSocket ── Fastify on Node.js
  │                                  ├── Prisma ── PostgreSQL
  │                                  └── Redis ── sessions, throttling, short-lived state
  └── Static frontend served separately (typically Nginx/Caddy)
```

## Technology

- **Frontend:** Static HTML/CSS and modular vanilla JavaScript.
- **Backend:** Node.js 20+ and Fastify (`backend/src/app.js`).
- **Database:** PostgreSQL accessed through Prisma (`backend/prisma/schema.prisma`).
- **Redis:** Shared login/API throttles and short-lived MFA setup state. Local development has an in-memory fallback for selected helpers; production requires Redis at startup.
- **Real-time:** Fastify WebSocket support for proctoring updates.

## Main Modules

- **Accounts and profiles:** registration, approval, sessions, password and MFA management, student/teacher/admin roles.
- **Exams and questions:** teacher-owned exam management, publishing, question editing, and review settings.
- **Groups:** enrollment and exam assignment controls with teacher ownership checks.
- **Attempts:** server-timed exam starts, answer autosave, submission, grading, and submission hashes.
- **Proctoring and audit:** student heartbeat/events, teacher/admin feeds, and recorded administrative actions.
- **Branding and webhooks:** configurable site branding and validated outbound webhook integrations.

## Deployment State

The repository includes a production example environment and a deployment runbook for a single-instance 500-user target. That target is not yet verified against the actual production database, Redis service, reverse proxy, or load test. See [[Known_Issues_And_Bugs]] and `backend/docs/DEPLOYMENT.md` before launch.

## Related Documents

- [[02_Architecture_Diagrams]]
- [[03_Database_Schema]]
- [[04_Authentication_And_Security]]
- [[05_API_Endpoints]]
- [[06_Developer_Setup_Guide]]
- [[Project_Roadmap]]

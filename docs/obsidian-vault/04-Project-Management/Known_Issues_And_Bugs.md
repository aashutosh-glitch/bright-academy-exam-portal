---
title: Known Issues & Deployment Checks
tags: [deployment, issues, ops, verification]
date_created: 2026-11-01
last_updated: 2026-11-19
status: verification-pending
---

# Known Issues & Deployment Checks

No open application bug is confirmed by this note. First-deployment feature work is present, but readiness against the real production environment has not been established.

## Required Before Production Launch

- [ ] Fill `.env.production` with unique secrets and real database/Redis URLs; remove or rotate seed credentials.
- [ ] Confirm the HTTPS reverse proxy forwards `Host`, `X-Forwarded-For`, and `X-Forwarded-Proto` and only the intended frontend origin is allowed.
- [ ] Run `npm run security:check` and `npm run integrity:check` against the intended deployment environment.
- [ ] Run the documented 500-user load test against production-equivalent PostgreSQL and Redis, then confirm the configured Prisma pool fits the database connection budget and app instance count.
- [ ] Verify health monitoring, backups, and a restore drill.

The pool parameters in `.env.production.example` (`connection_limit=20`, `pool_timeout=10`) are a starting point for a single application instance, not a measured capacity guarantee. See `backend/docs/DEPLOYMENT.md` for commands and pass criteria.

## Known Operational Limits

- The 500-user load target is documented but has not been demonstrated in this environment.
- Actual proxy, firewall, TLS, database tier, Redis persistence, backup retention, and recovery behavior depend on deployment configuration and cannot be confirmed from the repository.

## Related Documents

- [[01_System_Overview]]
- [[04_Authentication_And_Security]]
- [[06_Developer_Setup_Guide]]
- [[Project_Roadmap]]

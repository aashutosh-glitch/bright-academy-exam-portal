---
title: Project Roadmap
tags: [roadmap, features, ops, project-management]
date_created: 2026-11-01
last_updated: 2026-11-19
status: pre-deployment-verification
---

# Project Roadmap

## First Deployment Feature Set

- [x] Cookie sessions, CSRF checks, role checks, and teacher ownership controls.
- [x] Student, teacher, admin, and super-admin account flows, including teacher approval and admin password/session/login-counter actions.
- [x] Exam creation, publishing, question management, student groups, and review settings.
- [x] Timed attempts, answer autosave, submission grading and hashing, and proctor heartbeats/events.
- [x] Audit logging, branding settings, outbound webhooks, rate limiting, and Redis-backed production readiness checks.

Feature completion does not mean the production environment has been load-tested or operationally verified. Track remaining launch work in [[Known_Issues_And_Bugs]].

## After Launch

- [ ] Review user feedback and production monitoring before prioritizing additional features.
- [ ] Consider offline exam support, expanded import/export workflows, or advanced proctoring only after a separate scope and security review.

## Related Documents

- [[01_System_Overview]]
- [[Known_Issues_And_Bugs]]

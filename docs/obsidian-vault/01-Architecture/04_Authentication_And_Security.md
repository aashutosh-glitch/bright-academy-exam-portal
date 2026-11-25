---
title: Authentication & Security
tags: [security, rbac, sessions, csrf, proctoring]
date_created: 2026-11-01
---

# Authentication & Security

## Authentication and Sessions

- Login creates a random opaque session token. The database stores its hash; the browser receives the token in a cookie. This is cookie-based session authentication, not JWT bearer authentication.
- Session cookies are `HttpOnly`; production requires `COOKIE_SECURE=true`. Secure cookies use `SameSite=Strict`; local development uses `Lax`.
- Logout revokes the current server-side session. Password changes revoke prior sessions and issue a fresh session for the current user.
- Passwords are hashed with Argon2. Optional MFA uses TOTP; setup secrets are held in short-lived server-side state until verified.
- Unsafe requests use CSRF tokens.

## Roles and Access

Roles are `STUDENT`, `TEACHER`, `ADMIN`, and `SUPER_ADMIN`. Teacher access to exams and groups is restricted to resources they own; admin roles have broader management access. Students can only operate on their own attempts and assigned exams. Route handlers enforce these checks on the server.

## Abuse and Data Protection

- Login attempts and API write rates are throttled through Redis in production. Redis must be reachable at startup; login throttling returns a retry-later error when Redis is unavailable.
- Admin actions, including student login counter resets, are written to the audit log.
- Webhook targets are checked for unsafe/private addresses when saved and again before delivery; redirects are disabled and the validated address is pinned for the outbound request.
- Production errors return a generic message; logs redact passwords, cookies, and tokens.
- Fastify trusts proxy headers in production. The deployment proxy must pass the original host, client IP, and HTTPS protocol accurately.

## Production Configuration

Set a unique `SESSION_SECRET` of at least 32 characters, `COOKIE_SECURE=true`, the exact HTTPS frontend origin in `FRONTEND_ORIGINS`, and working production PostgreSQL and Redis URLs. Do not use example seed credentials in production.

Security behavior has been reviewed in code, but deployment checks and the 500-user load test still need to pass against the actual production services. See [[Known_Issues_And_Bugs]].

## Related Documents

- [[01_System_Overview]]
- [[03_Database_Schema]]
- [[05_API_Endpoints]]
- [[User_Guide_Students]]
- [[User_Guide_Proctors]]

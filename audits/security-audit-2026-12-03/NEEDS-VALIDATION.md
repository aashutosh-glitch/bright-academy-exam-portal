# Needs validation — prioritized leads (no severity assigned)

These are not confirmed vulnerabilities. Each names a real source path and the exact fact that is missing.

## 1. Rate limits key on `req.ip` while `trustProxy` is enabled

**Affected boundary:** anonymous client → login brute-force throttle and the global request limit.

**Source trace**

1. `backend/src/app.js:40` — `trustProxy: env.nodeEnv === 'production'`, with no hop count and no proxy CIDR allowlist, so in production `req.ip` is derived from `X-Forwarded-For`.
2. `backend/src/app.js:94` — `keyGenerator: (req) => req.ip` keys the global limiter.
3. `backend/src/routes/authRoutes.js` — `rateLimitLogin` keys the login limiter as `login:${ip}:${normalizeEmail(email)}`, again from `request.ip`, and throws `403 Too many login attempts` after `MAX_LOGIN_ATTEMPTS_PER_15_MIN` (default 8).

**Exact blocker:** the repository does not establish whether the Node listener is reachable without a proxy that overwrites `X-Forwarded-For`. `backend/src/config/env.js:37` defaults `HOST` to `127.0.0.1`, but the Docker/compose/deployment files may publish the port; that deployment fact decides whether an arbitrary header can reset the counters.

**Bounded local next step:** in a disposable sandbox with an isolated loopback network namespace and proxy trust enabled, send repeated `POST /api/auth/login` attempts for one account, rotating `X-Forwarded-For` each time; observe whether the 8-attempt threshold is ever reached. Do not run this against the project's real database.

**Owner-observed deployment check:** confirm from `backend/docs/DEPLOYMENT.md` and the container configuration (a) whether the API port is published directly outside the proxy, and (b) whether the proxy sets and overwrites `X-Forwarded-For`. Fix if either is true: pass the proxy CIDR to `trustProxy` and/or trust only the last hop.

**Resolution:** if the listener is proxy-only and the header is overwritten, this lead is refuted — record it as `rejected` on the next run.

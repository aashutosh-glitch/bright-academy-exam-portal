# GitHub Deployment Checklist

## Files To Commit

Frontend:

- `index.html`
- `admin.html`
- `student.html`
- `paper-preview.html`
- `js/frontend-config.js`
- `js/frontend-config.example.js`
- `js/api/`
- `js/login/`
- `js/admin/`
- `js/student/`
- `css/common/`
- `css/pages/`
- `logo.png`
- `server.js`

Backend:

- `backend/src/`
- `backend/prisma/schema.prisma`
- `backend/prisma/migrations/`
- `backend/prisma/seed.js`
- `backend/scripts/`
- `backend/package.json`
- `backend/package-lock.json`
- `backend/Dockerfile`
- `backend/docker-compose.yml`
- `backend/deploy/docker-compose.production.yml`
- `backend/.env.example`
- `backend/.env.production.example`
- `backend/docs/`
- `backend/README.md`

Repository:

- `.gitignore`
- `.github/workflows/backend-checks.yml`
- `README.md`
- `docs/deployment/GITHUB_DEPLOY_CHECKLIST.md`

## Files Not To Commit

- `.env`
- `.env.*` except example files
- `backend/.env`
- `backend/.env.production`
- `backend/node_modules/`
- `backend/.infra/`
- `backend/.tools/`
- `backend/deploy/backups/`
- `*.dump`
- logs and temporary files

## Before First Push

```bash
git init
git status --short
git add .
git status --short
git commit -m "Prepare Bright Academy exam portal for deployment"
git branch -M main
git remote add origin <your-github-repo-url>
git push -u origin main
```

Before committing, confirm `git status --short` does not show real env files, local database folders, backups, or `node_modules`.

## Before Production Deployment

```bash
cd backend
npm audit --omit=dev
npm run prisma:deploy
npm run security:check
npm run integrity:check
npm run healthcheck
```

Then run a full load test before a real exam:

```bash
LOAD_TEST_USERS=500 LOAD_TEST_CONCURRENCY=75 GLOBAL_RATE_LIMIT_PER_MINUTE=5000 AUTH_RATE_LIMIT_PER_MINUTE=1000 npm run load:test
```

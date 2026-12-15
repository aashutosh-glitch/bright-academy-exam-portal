# Clean GitHub File Manifest

Use this manifest to confirm the repository is safe to push.

## Commit These Files And Folders

Root/frontend:

- `.gitignore`
- `README.md`
- `docs/deployment/GITHUB_DEPLOY_CHECKLIST.md`
- `docs/deployment/CLEAN_GITHUB_FILES.md`
- `.github/workflows/backend-checks.yml`
- `index.html`
- `admin.html`
- `student.html`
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

- `backend/.dockerignore`
- `backend/.env.example`
- `backend/.env.production.example`
- `backend/.gitignore`
- `backend/Dockerfile`
- `backend/README.md`
- `backend/docker-compose.yml`
- `backend/deploy/docker-compose.production.yml`
- `backend/docs/`
- `backend/package.json`
- `backend/package-lock.json`
- `backend/prisma/`
- `backend/scripts/`
- `backend/src/`

## Never Commit

- `backend/.env`
- `backend/.env.production`
- any real `.env` file
- `backend/node_modules/`
- `backend/.infra/`
- `backend/.tools/`
- `backend/deploy/backups/`
- database dumps such as `*.dump`
- local logs
- production passwords, session secrets, or seed passwords

## Final Local Commands Before Push

```bash
cd backend
npm audit --omit=dev
npm run prisma:generate
npm run security:check
npm run integrity:check
npm run healthcheck
```

Then from the repository root:

```bash
git status --short
git add .
git status --short
git commit -m "Prepare Bright Academy exam portal for GitHub deployment"
git branch -M main
git remote add origin <your-github-repo-url>
git push -u origin main
```

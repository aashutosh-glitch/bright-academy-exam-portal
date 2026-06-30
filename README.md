# Bright Academy Examination Portal

Secure examination portal with a static frontend and a Node/Fastify backend.

## Project Structure

- `index.html`, `admin.html`, `student.html`: frontend pages
- `js/frontend-config.js`: frontend API URL configuration
- `js/api/`: frontend API bridge, CSRF handling, payload builders, and response normalizers
- `js/login/`: sign-in, account creation, login UI, and auto-redirect logic
- `js/admin/`: admin dashboard, exams, question bank, users, proctoring, grades, and audit logic
- `js/student/`: student dashboard, exam runner, autosave, proctoring, submission, and review logic
- `css/common/shared.css`: shared CSS index file
- `css/common/foundation/`: design tokens, reset, and base typography
- `css/common/components/`: reusable buttons, forms, tables, modals, profile, and feedback styles
- `css/common/layout/`: app shell, sidebar, headers, and dashboard layout
- `css/common/utilities/`: reusable helper classes
- `css/pages/`: page CSS indexes and page-specific feature folders
- `backend/`: Fastify API, Prisma schema, scripts, Docker deployment files
- `backend/prisma/`: database schema, migrations, seed script
- `backend/docs/DEPLOYMENT.md`: production deployment runbook

## Local Frontend

```bash
python3 -m http.server 8790
```

Open:

```text
http://127.0.0.1:8790/index.html
```

The frontend reads the backend API URL from `js/frontend-config.js`.

## Local Backend

```bash
cd backend
cp .env.example .env
npm install
npm run db:start
npm run prisma:migrate -- --name init
npm run seed
npm run start
```

Health check:

```bash
curl http://127.0.0.1:4000/health
```

## Required Checks Before Deployment

```bash
cd backend
npm audit --omit=dev
npm run prisma:deploy
npm run security:check
npm run integrity:check
npm run healthcheck
```

Run the 500-user readiness test before a real exam window:

```bash
LOAD_TEST_USERS=500 LOAD_TEST_CONCURRENCY=75 GLOBAL_RATE_LIMIT_PER_MINUTE=5000 AUTH_RATE_LIMIT_PER_MINUTE=1000 npm run load:test
```

## Production Deployment

Read the full runbook:

```bash
backend/docs/DEPLOYMENT.md
```

For production, update `js/frontend-config.js`:

```js
window.BRIGHT_CONFIG = {
  apiBase: 'https://api.exam.brightacademy.edu.np/api'
};
```

Never commit real `.env` files, database dumps, local runtime folders, or production secrets.

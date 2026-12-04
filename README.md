# Bright Academy Examination Portal

Secure examination portal with a static frontend and a Node/Fastify backend.

## Project Structure

- `index.html`, `admin.html`, `student.html`, `paper-preview.html`: generated static frontend pages
- `html-src/`: feature-organized source fragments for those pages
- `scripts/build-html.py`: assembles the source fragments into the root pages
- `js/frontend-config.js`: frontend API URL configuration
- `js/api/`: frontend API bridge, CSRF handling, payload builders, and response normalizers
- `js/shared/portal-format.js` contains the text and question-option formatters used by both portals.
- `js/login/`: sign-in, account creation, login UI, and auto-redirect logic
- `js/admin/`: dashboard, exams, proctoring, grade reports, audit, branding, profile, and UI logic
- `js/admin/attempt-review.js`: detailed review of a student's submitted attempt
- `js/admin/question-bank/`: question list, editor templates, media, drafts, and save actions
- `js/admin/users/`: registry, student sections, user management, and bulk import
- `js/student/`: dashboard, profile, proctoring, grading, submission, and review logic
- `js/student/exam/`: shared exam state, pre-exam entry flow, and active question runner
- `js/student/data.js` synchronizes exams, memberships and attempts. `js/student/results.js` renders the results page.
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

Keep shared styles in `css/common/` and page-specific styles beside the feature in `css/pages/`. The CSS indexes define cascade order. Each document head has a `<!-- styles: ... -->` marker for its shared and page indexes. The build expands plain local imports into direct links and versions each stylesheet by its contents.

After editing an HTML fragment, CSS file, or CSS index, rebuild and check the generated pages:

```bash
python3 scripts/build-html.py
python3 scripts/build-html.py --check
```

The root HTML pages remain the files served locally and in production.

```bash
PORT=8790 node server.js
```

Open:

```text
http://127.0.0.1:8790/index.html
```

The frontend reads the backend API URL from `js/frontend-config.js`.

Admin and student scripts are classic browser scripts loaded in order by their HTML pages. Keep their shared global names and script order intact when editing or moving code.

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

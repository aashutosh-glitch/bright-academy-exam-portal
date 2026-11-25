---
title: Administrator User Guide
tags: [user-guide, admin, management, question-bank, configuration]
date_created: 2026-11-01
last_updated: 2026-11-19
---

# Administrator User Guide

Administrators manage accounts, exam groups, exams, branding, and system settings in `admin.html`. Teacher accounts manage their own exams and groups; only `ADMIN` and `SUPER_ADMIN` can perform administrator-only account actions.

## User Management

- Create and update student or teacher accounts and approve pending teachers.
- Use **Force Logout** in the admin UI to revoke active sessions.
- The backend also provides admin-only `POST /api/users/:id/reset-password` and `POST /api/users/:id/reset-login` endpoints. Reset-login clears the student's IP-specific failed-login counters and is audited; it does not reset the general per-IP API rate limit. These actions are API endpoints and are not currently surfaced as buttons in the admin UI.
- Supported account roles are `STUDENT`, `TEACHER`, `ADMIN`, and `SUPER_ADMIN`; there is no separate `PROCTOR` role.

## Exams and Groups

- Create and schedule exams, add questions, and publish when ready.
- Manage group membership/allowlists and assign exams to groups.
- Teachers can manage only exams and groups they own; administrators can manage across owners.
- Set whether students may view answer reviews after submission.

## Proctoring, Records, and Branding

- The live proctoring views show attempt status, student heartbeat, and recorded proctoring events. Teachers see their own exams; administrators can see across exams.
- Use audit logs for administrative changes and security-relevant actions.
- Branding can be changed in the admin portal. Webhooks are managed in the backend API by authorized staff.

## Related Documents

- [[01_System_Overview]]
- [[03_Database_Schema]]
- [[04_Authentication_And_Security]]
- [[05_API_Endpoints]]
- [[User_Guide_Proctors]]

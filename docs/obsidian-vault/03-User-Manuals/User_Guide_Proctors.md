---
title: Proctoring Guide
tags: [user-guide, proctoring, invigilation, live-monitoring]
date_created: 2026-11-01
last_updated: 2026-11-19
---

# Proctoring Guide

Proctoring is available to authorized teachers and administrators; the system does not define a separate `PROCTOR` login role.

## Monitoring Attempts

1. Sign in with your teacher or administrator account.
2. Open the proctoring view in `admin.html` and select an exam you are allowed to manage.
3. Review active attempt status, heartbeat activity, and recorded proctor events. Teachers are limited to exams they own.

Students send heartbeats and proctor events during an attempt. Staff feeds are available through `/api/proctor-feed` or `/api/exams/:examId/proctor-feed`; live UI updates use the backend WebSocket connection.

## Current Scope

The backend records and displays activity; no extra-time or manual terminate-attempt action is exposed by the current API. Timed attempts submit automatically when their server-side deadline expires. Use the exam's review and attempt records when investigating a session.

## Related Documents

- [[01_System_Overview]]
- [[04_Authentication_And_Security]]
- [[User_Guide_Students]]
- [[User_Guide_Admins]]

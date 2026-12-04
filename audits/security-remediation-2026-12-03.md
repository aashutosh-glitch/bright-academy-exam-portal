# Security remediation, 3 December 2026

| Order | Module | Outcome |
| --- | --- | --- |
| 1 | Audit logs | User snapshots retain ID, name, email, role and status. Reads also sanitize historical records. Teachers see their own activity. The migration removes historical account fields outside the allowlist and webhook configurations from branding snapshots. |
| 2 | Profiles | Profile reads and edits share the login response's explicit public field list. |
| 3 | Branding | Public responses contain branding schema fields only. Branding edits merge those fields into stored settings to preserve private integration configuration. |
| 4 | Proctoring | Event delivery checks live staff sessions, role and exam ownership. Students can send heartbeats. |
| 5 | Email changes | A change requires a single-use proof delivered to the new address, bound to the session and destination with a ten-minute expiry. The database checks and consumes the proof in the update. |

## Verification

All 14 backend unit tests passed, including four security regression tests. The migration applied to the dedicated PostgreSQL E2E database. All 12 Playwright tests passed. JavaScript syntax checks passed for 117 files. Mail delivery and staff delivery policy were tested with fixtures.

## Release workflow

1. Review the historical audit field removal and coordinate backup handling.
2. Generate the Prisma client during the build, apply migrations with npm run prisma:deploy from backend, then release the backend and matching browser assets.
3. Verify delivery to a controlled mailbox and proctor visibility with authorized staff accounts.
4. Rotate potentially exposed webhook signing keys with their receivers and re-enroll MFA for affected accounts. Review access to old exports and backups.

Cross-teacher exam management remains intentional. Proxy-dependent rate limiting still requires validation against the deployed ingress configuration.

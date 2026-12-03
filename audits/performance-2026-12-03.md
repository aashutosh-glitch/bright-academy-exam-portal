# Exam portal performance audit

| Priority | Path | Evidence and change |
| --- | --- | --- |
| P1 | Teacher exam folders, js/admin/exams.js | Closed folders rendered every paper and repeated every unfiled option. With 1,000 synthetic exams, 500 unfiled papers and 40 named folders, the actual renderer produced 1,494,989 bytes of HTML with 20,040 options. Rendering only the selected panel produced 12,791 bytes and zero options while closed. This measures generated markup before DOM parsing. |
| P1 | Student autosave, js/student/timer-autosave.js | The 30-second callback resent acknowledged answers. In a simulated idle hour with a saved answer the old callback made 120 save calls. The new callback makes zero while retaining all proctor updates. Failed writes remain eligible for retry. |
| P1 | Answer validation and submission, backend/src/routes/attemptRoutes.js | Autosave now requests validation fields only for questions in the submitted batch. Submission fetches timing metadata and lets the existing grading transaction read answers and questions once. Query scope was verified from source. |
| P2 | Student portal rendering, js/student/core.js | A populated full render previously read and parsed session storage nine times across the dashboard, groups, exam lists and results. The full render now shares one snapshot. Standalone render calls still read current data. |

The review also covered page entry points, static assets, CSS loading, proctor updates, and build output. The teacher page uses 70 local script and stylesheet links. Its critical-path impact depends on hosting, caching and compression. Browser timing on a production connection and concurrent database throughput were not measured.

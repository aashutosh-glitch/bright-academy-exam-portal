# CSS organization and exam-list rendering

Reviewed the login, teacher and student stylesheet entry points, their generated HTML, and the teacher exam list and folder renderer.

| Local stylesheets loaded in Chromium | Before | After |
| --- | ---: | ---: |
| Login | 19 | 19 |
| Teacher | 44 | 36 |
| Student | 29 | 27 |

The HTML build now emits direct links in manifest order. This removes three nested import levels on the teacher page and one on the student page. A stylesheet's URL changes when its contents change. These counts describe stylesheet discovery with external fonts excluded. They do not measure elapsed page-load time.

The page manifests specify load order. Feature-specific style rules live with the feature, including the exam drag handle, editor controls, analytics layout and question review. Shared components remain under css/common. The README describes how to regenerate and check the three HTML files.

The teacher exam renderer reads one data snapshot, indexes groups and folders once and groups papers by folder in one pass. Previously, rendering could read storage for each exam or rescan the full list for each folder.

Verification includes a stylesheet build test for cascade order, cache invalidation and preservation of conditional imports, plus the existing teacher and student browser workflows. Production traffic and rendering on physical devices were outside the measurement.

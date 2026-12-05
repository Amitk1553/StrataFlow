# B7 backend review

Scope is Assignment 4, beginning halfway down page 7 and continuing through page 8. The preceding variants and five-question document-search panel on page 7 belong to Assignment 3. The statuses below describe the assignment as delivered through the backend. Browser-only acceptance steps are marked separately.

| PDF requirement | Status | Evidence and remaining work |
| --- | --- | --- |
| Contractor raises, corrects and resubmits a package/layer RFI | Done | [Workflow API test](../backend/tests/integration/workflow.test.js) creates, edits and submits. [Decision test](../backend/tests/integration/decisions.test.js) resubmits R1 with the same RFI number, rechecks coverage and preserves R0. |
| Engineer schedules, inspects and decides | Done | [Workflow](../backend/tests/integration/workflow.test.js) exercises scheduling and inspection. [Decisions](../backend/tests/integration/decisions.test.js) covers all three outcomes. |
| Project manager uploads a monthly plan and watches the dashboard | Partly | [Dashboard integration tests](../backend/tests/integration/dashboard-admin.test.js) exercise upload, re-upload and report reads. The management dashboard screen awaits the frontend phase. |
| Admin sets up 20 km packages, layer order and users | Done | [Admin integration tests](../backend/tests/integration/dashboard-admin.test.js) verify 20,000 m packages, memberships, account changes, valid reordering and refusal of an order that would invalidate existing work. |
| 1. Server-side state machine, roles and reason for refusal | Done | [Revision unit tests](../backend/tests/unit/revision.test.js) check every status pair and role. [Workflow](../backend/tests/integration/workflow.test.js) checks refusal and current version through HTTP. |
| 2. Lower-layer approval, named gaps and no active overlap | Done | [Workflow](../backend/tests/integration/workflow.test.js) checks multiple gaps, active overlaps, touching endpoints and simultaneous submissions. [Database tests](../backend/tests/integration/database.test.js) exercise the exclusion constraint directly. |
| 3. Split partial approvals and create a draft revision for rejected stretches | Done | [Decision tests](../backend/tests/integration/decisions.test.js) verify the split, disjoint rejected pieces, R1/R2, revision display numbers and rollback after a failed audit write. |
| 4. Approved union length per package/layer | Done | [Range tests](../backend/tests/unit/ranges.test.js) verify deduplication. The [panel](../backend/tests/integration/decisions.test.js) reads exactly 0.3 km from the progress API. |
| 4. Status-coloured strip and click to list RFIs | Partly | [Dashboard unit tests](../backend/tests/unit/dashboard.test.js) verify precedence and all covering RFI ids. [Dashboard integration tests](../backend/tests/integration/dashboard-admin.test.js) verify boundaries, scoped history and rendered PNG pixels. Interactive clicking awaits the frontend. |
| 5. Cumulative planned/actual per layer and days behind | Partly | [Dashboard unit tests](../backend/tests/unit/dashboard.test.js) cover dated approvals, overlap, missing months, leap February, future targets and elapsed days. [HTTP tests](../backend/tests/integration/dashboard-admin.test.js) verify month replacement. Chart rendering awaits the frontend. |
| 6. Stuck stretches over 30 days and inspections waiting over 48 hours | Done | [Dashboard unit](../backend/tests/unit/dashboard.test.js) and [HTTP tests](../backend/tests/integration/dashboard-admin.test.js) check strict boundaries and subtract partial next-layer coverage. |
| 7. Simultaneous engineers, one success and a clear conflict | Done | [Workflow](../backend/tests/integration/workflow.test.js) races scheduling and inspection. [Panel](../backend/tests/integration/decisions.test.js) races two distinct engineer logins on the same decision, checks the 409 details and counts progress once. |
| 8. Audit changes with actor, time, old and new values. Test chainage and state machine | Done | [Workflow](../backend/tests/integration/workflow.test.js) checks counter allocation and the sequence of audit snapshots. [Database](../backend/tests/integration/database.test.js) and [rollback](../backend/tests/integration/decisions.test.js) tests check immutability and atomicity. [Range](../backend/tests/unit/ranges.test.js) and [revision](../backend/tests/unit/revision.test.js) suites cover the domain rules. |
| Stretch. Km done as of a past date | Done | [Historical progress test](../backend/tests/integration/dashboard-admin.test.js) checks the day before the seeded GSB approval and the approval date itself. |
| Stretch. Weekly progress PDF per package | Done | [Export test](../backend/tests/integration/dashboard-admin.test.js) checks new and cumulative km, file type and response. A live download was opened with a PDF reader and checked for six named layers. |
| Stretch. Strip PNG export | Done | [Export test](../backend/tests/integration/dashboard-admin.test.js) decodes the PNG, verifies its dimensions and checks the approved and gap colours and layer-label area. |
| Variant A. Configurable curing times | Done after B7 | Self-selected. [Curing integration tests](../backend/tests/integration/curing.test.js) cover both configured waits, exact boundaries, mixed approval times and uncovered stretches. |
| Variant B. Revoke failed lab approvals, flag upper work and reduce progress | Outside selected scope | Variant A was chosen. |
| Variant C. Realigned chainage at 14+600 | Outside selected scope | Variant A was chosen. |
| Variant D. 100 m minimum with short-gap exception | Outside selected scope | Variant A was chosen. |
| Panel. GSB gap, partial WMM, then two concurrent approvals | Partly | The complete [HTTP panel test](../backend/tests/integration/decisions.test.js) passes with two independently authenticated engineers. The literal two-browser walkthrough awaits the frontend. |

## Route security

The [route matrix](../backend/tests/integration/dashboard-admin.test.js) iterates the OpenAPI operations. The [Swagger inventory test](../backend/tests/integration/dashboard-admin.test.js) checks the methods and paths against the expected list. Positive workflow tests exercise permitted callers. The matrix checks anonymous callers on protected routes and the applicable role and membership denials. These are application access-control checks.

| Routes under /api/v1 | Access checked |
| --- | --- |
| Health, login, OpenAPI and Swagger UI at /api-docs/ | Public by design. Health returns database availability. Login uses bcrypt, JWT and throttling. Invalid credentials and throttling are covered by [access tests](../backend/tests/integration/access.test.js). Swagger and its static bundle expose the API contract. |
| Package discovery and package layer catalogue | Authenticated discovery returns the caller's memberships. Layer reads require membership. |
| RFI list, detail, history | Package membership plus contractor organisation filtering. An inaccessible RFI returns the same 404 as a missing one. |
| Draft creation, editing, submission | Contractor and package membership required. Ownership comes from the authenticated organisation. Draft changes and submission check revision status and version. |
| Schedule, inspect, decision | Member engineer and exact status/version required. Failed updates are transactional. |
| Progress including as-of, strip, planned/actual, stuck, weekly PDF, strip PNG | Member engineer, project manager or admin. Export requests use the same package and role checks as live reports. |
| CSV plan upload | Member project manager. Body size, header, month, layer, numeric km and duplicate rows are checked before replacement commits. |
| Package roster | Member project manager or admin. Responses omit password hashes. |
| Admin package list, creation and membership replacement | Admin required. Listing is membership-scoped. Membership replacement requires an existing member admin and rolls back invalid references. |
| Admin layer list/order, users list/create/update and organisation list | Admin required. User responses and audit snapshots exclude passwords and hashes. Account edits invalidate earlier JWTs. |

The overlap error intentionally returns the conflicting RFI number and intersection across organisations, as required by AGENTS.md. Full detail and history remain organisation-scoped. Prisma and its generated client remain pinned to 6.19.3. The two Prisma CLI subdependencies flagged in previous phases were updated and npm audit was rerun.

## Empty database check

A separate Compose project used a verified-absent named volume and host port 3088. `docker compose up --build --wait` created PostgreSQL, applied migrations, seeded the demo and waited for readiness. Live checks signed in as the project manager and read both packages. PKG-1 returned 1 km each for Embankment and Subgrade, 0.8 km for GSB and zero for WMM, DBM and BC. The panel makes its own changes in an isolated test schema.

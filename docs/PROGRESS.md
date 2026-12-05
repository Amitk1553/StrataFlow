# Progress

## Backend setup — December 5, 2026

- Implemented the JavaScript Express app, startup environment validation, JSON request logging, error handler, PostgreSQL connection and health endpoint. Pinned Prisma CLI and client to 6.19.3.
- Ran `docker compose up --build --wait`. Both the API and database became healthy. A host request to `/api/v1/health` returned HTTP 200 with `database: connected`. Its request ID matched the API log entry.
- Ran `docker compose run --build --rm tests`. All 11 tests passed, including the connection to the separate PostgreSQL test database, the HTTP 503 outage response, malformed JSON and unknown routes.
- npm audit reports four high-severity package findings in the Prisma CLI dependency tree. Its suggested major upgrade conflicts with the Prisma 6 requirement.

## Schema, demo data and access — December 5, 2026

- Added the Prisma models, two PostgreSQL migrations, atomic RFI numbering, active-range exclusion constraint and append-only audit trigger. Compose applies migrations and seeds both packages before serving requests.
- Added bcrypt login, one-hour JWTs, login rate limiting and server-side role, membership and organisation checks for package reads.
- Applied both migrations to the separate test database and ran all 26 tests successfully. Database tests covered invalid metre ranges, mismatched parent scope, duplicate revisions, concurrent overlap, audit immutability and repeat seeding. API tests covered scoped lists and details, roles, membership, invalid credentials and login throttling.
- Verified the running API with both contractor accounts. Each saw three distinct RFIs in PKG-2. Alpha received HTTP 404 for a Beta RFI. Prisma reported the demo schema up to date.

## B3 domain logic — December 5, 2026

- Added pure JavaScript functions for chainage, interval arithmetic, inspection decisions and role-checked revision transitions.
- Ran `docker compose run --build --rm tests`. All 54 tests passed, including 28 new unit tests. The tests cover multiple gaps, touching and overlapping ranges, unsorted and invalid input, the panel examples and every combination of known status, destination and role.

## B4 RFI workflow — December 5, 2026

- Added contractor draft creation, draft editing and submission, and engineer scheduling and inspection. Mutations check revision status and version and write audit snapshots with segment changes in the same transaction.
- Submission checks the approved union on the layer immediately below, reports every gap and checks active segments across organisations. A database row lock coordinates submissions per package and layer. PostgreSQL also enforces the exclusion constraint.
- Ran the full Compose suite against `strataflow_test`. All 58 tests passed. The API race produced one submitted revision and one 409 with the winning RFI number and intersection. The losing draft retained its original segments, version and audit history. Concurrent scheduling also produced one winner.

## B5 decisions and concurrency — December 5, 2026

- Implemented the engineer decision endpoint. A conditional PostgreSQL update checks the inspected status and expected version before replacing pending segments. The outcome, any follow-up revision and both audit snapshots commit together.
- Ran the full Compose suite against PostgreSQL. All 61 tests passed. The panel test used a freshly seeded PKG-1 in an isolated test schema, checked the GSB gap, verified 0.3 km of approved WMM and the R1 range, and recorded one 200 and one 409 for simultaneous approvals. The additional 200 m counted once.
- Verified full rejection, disjoint rejected ranges, R1 resubmission and a subsequent R2. A database constraint forced the final draft audit insert to fail. The rollback test verified that the prior version, pending segments, revision count and audit history survived intact, then retried successfully.

## B6 progress and admin — December 6, 2026

- Added package progress, strip pieces with RFI ids, monthly plan replacement by CSV, cumulative planned and actual km, days behind, stuck stretches, waiting inspections and scoped RFI history.
- Added admin package provisioning and membership, layer ordering and user management with transactional auditing. Swagger UI documents all 26 application operations at `/api-docs/`.
- Ran the full Compose suite against PostgreSQL. All 71 tests passed, including the panel test through the progress API, strict age boundaries, layer precedence, leap-month interpolation, CSV replacement and admin access checks.
- Verified the live Swagger UI returned HTTP 200 and a project manager could read the six layers of PKG-1. GSB reported 0.8 km and WMM reported zero in the clean demo.

## B7 backend review — December 6, 2026

- Reviewed Assignment 4 on pages 7–8. The [requirement table and route security review](BACKEND_REVIEW.md) identify the proving tests, browser-only acceptance work and pending variant selection.
- Completed historical progress, on-demand weekly PDF and PNG strip export. Added non-admin package/layer discovery, revision display numbers and counter audit records. Protected existing lower-layer coverage during reordering and invalidated old sessions after account updates.
- Ran the final build from an absent PostgreSQL volume in an isolated Compose project on port 3088. All four migrations applied, the seed loaded and the services became healthy. Parsed a weekly PDF, decoded a strip PNG, and verified both package memberships and the PKG-1 baseline.
- Ran all 74 tests against PostgreSQL. Route checks cover all 30 documented operations, including role and membership boundaries, and anonymous access. Simultaneous scheduling, inspection and decision tests exercise separate engineer identities. The panel produced 0.3 km and a single winning approval. npm audit reported zero known vulnerabilities after updating the two Prisma CLI subdependencies.

## Self-selected Variant A — December 6, 2026

- Recorded the choice of curing time in AGENTS.md, README and the assumptions. Added the per-lower-layer rule table, upgrade migration and fresh seed defaults. Every submission and resubmission uses the workflow clock to check each segment's eligibility.
- Ran the full PostgreSQL suite. All 77 tests passed, including the panel and three new integration cases for GSB, DBM and mixed approval times. Both configured waits were exercised one millisecond before, exactly at and one millisecond after the deadline.
- Ran Compose against the existing demo database and queried the migrated configuration. GSB had 24 hours, DBM had 72 hours and every other layer had an effective wait of zero. The API health check confirmed PostgreSQL connectivity.

## F1 shell and login — December 6, 2026

- Added the JavaScript Next.js App Router frontend and a Compose service on localhost port 3001. Login uses the existing backend, with an HTTP-only session cookie and a current-account endpoint for role and identity.
- Added protected navigation, package-scoped read-only views, sign-out, session restoration, and loading, empty and retryable error states.
- Built the production frontend and ran all three services with `docker compose up --build --wait`. All 77 backend tests and all six Chrome browser tests passed. Browser tests exercised all four roles, package isolation, invalid credentials, session persistence, protected URLs, sign-out, empty inspections and recovery from an interrupted real request.

## F2 RFI screens

- Added contractor draft creation, editing, submission and correction revisions. Engineers can schedule, inspect, approve in full, approve selected stretches or reject from the phone layout.
- Both roles can open revision and audit history. Submission errors show chainage gaps, curing deadlines or the conflicting RFI. A stale decision shows the server's current state and a reload action.
- Built the production frontend. All 77 backend tests and all eight Chrome browser tests passed against isolated PostgreSQL databases. The browser tests covered missing coverage, overlapping requests, conflicting decisions from two engineers, a 375-pixel engineer viewport, corrections through R2 and the final history.

## F3 dashboard and administration

- Added the interactive road strip with keyboard and pointer selection, a cumulative planned and actual chart by layer, days behind, stuck stretches, overdue inspections and monthly plan CSV upload.
- Added admin screens for user creation and editing, package creation, membership changes and layer ordering. The screens use the existing authenticated API.
- Built and ran Compose. All 77 backend tests and all ten Chrome tests passed. The new browser checks exercised strip drill-down, a gap with no RFIs, overdue work, account and membership changes, invalid layer ordering, CSV validation and month replacement with updated chart values and delay.

## Email signup and local configuration

- Added public email registration and linked it from sign-in. The existing JWT login accepts the newly registered credentials. New contractors start with a separate organisation and empty package list.
- Configured the local Compose stack with a private signing key in the ignored root .env and added a shareable .env.example. Verified that the running API received the key.
- All 78 backend tests and 11 Chrome tests passed, including concurrent duplicate signup, role and membership isolation, and the browser registration-to-login flow.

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

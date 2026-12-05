# StrataFlow

StrataFlow tracks requests for inspection and road progress. The backend supports login and package-scoped reads of the seeded inspection records.

## Run and check

Start Docker Desktop with Linux containers. From the repository root, run the following in PowerShell.

```powershell
docker compose up --build --wait
curl.exe -i http://localhost:3000/api/v1/health
```

Expect HTTP 200 and this body when PostgreSQL answers the query.

```json
{"success":true,"data":{"status":"ok","database":"connected"}}
```

Run the tests, inspect the request logs and stop the services with these commands.

```powershell
docker compose run --build --rm tests
docker compose logs --tail 10 api
docker compose --profile test down
```

The tests start their own PostgreSQL instance with the database `strataflow_test`. Normal startup starts only the API and its persistent database. The API binds to localhost. Set `$env:API_PORT` before starting Compose to choose another host port.

## Backend

Express 5 handles HTTP in plain JavaScript ES modules. Zod checks environment settings before the server listens. Pino writes JSON logs to stdout with a request ID, method, route, status and elapsed time. The response includes the same ID in `X-Request-Id`. The error middleware uses the common API envelope. Helmet sets security headers. Set `CORS_ORIGIN` in the API environment to allow a browser frontend on another origin.

Prisma and its JavaScript client are pinned to 6.19.3. Compose applies migrations and seeds the demo in one transaction on first startup. Restarts preserve edits. Each RFI belongs to a package, layer and organisation. Revisions hold the requested ranges and status. Segments hold the metre intervals and their outcomes. PostgreSQL enforces the active-range exclusion constraint and protects the append-only audit log.

## Demo logins

The local demo password is `StrataFlow-Demo-Only` for these accounts. To choose a different password, set `DEMO_PASSWORD` before the database is first seeded.

| Email | Role | Packages |
| --- | --- | --- |
| alpha@demo.test | Alpha Roads contractor | PKG-1, PKG-2 |
| beta@demo.test | Beta Roads contractor | PKG-2 |
| engineer1@demo.test, engineer2@demo.test | Engineer | Both |
| manager@demo.test | Project manager | Both |
| admin@demo.test | Admin | Both |

Sign in and read Alpha Roads' RFIs in PowerShell.

```powershell
$api = 'http://localhost:3000/api/v1'
$body = @{ email = 'alpha@demo.test'; password = 'StrataFlow-Demo-Only' } | ConvertTo-Json
$login = Invoke-RestMethod -Method Post -Uri "$api/auth/login" -ContentType 'application/json' -Body $body
$headers = @{ Authorization = "Bearer $($login.data.token)" }
$list = Invoke-RestMethod "$api/packages/PKG-2/rfis" -Headers $headers
$list.data | Select-Object id, number, organisationId
Invoke-RestMethod "$api/packages/PKG-2/rfis/$($list.data[0].id)" -Headers $headers
```

Package members can read RFIs. Contractor reads also require the same organisation. Out-of-scope package and RFI lookups return 404. Only member admins and project managers can read `GET /api/v1/packages/:code/members`.

Bearer tokens expire after one hour. Set `JWT_SECRET` to a private random value of at least 32 characters for stable logins across restarts. Local development generates a fresh signing key per process when the setting is absent. Production mode requires the setting. Ten failed login attempts from the same IP in 15 minutes trigger a 429 response.

The app factory is in [backend/src/app.js](backend/src/app.js). Runtime configuration and shutdown are wired in [backend/src/server.js](backend/src/server.js). Vitest covers environment validation and Supertest exercises the Express app.

See [assignment decisions](docs/ASSUMPTIONS.md) and [verified progress](docs/PROGRESS.md).

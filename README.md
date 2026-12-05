# StrataFlow

StrataFlow tracks requests for inspection and road progress. This first phase provides the backend and a database health check.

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

Prisma and its JavaScript client are both pinned to 6.19.3. PostgreSQL supports the range constraints and transactions needed for the later RFI workflow. The Prisma schema currently configures only the connection and client generator. The health route executes `SELECT 1`.

The app factory is in [backend/src/app.js](backend/src/app.js). Runtime configuration and shutdown are wired in [backend/src/server.js](backend/src/server.js). Vitest covers environment validation and Supertest exercises the Express app.

See [assignment decisions](docs/ASSUMPTIONS.md) and [verified progress](docs/PROGRESS.md).

# Health Check — Delta Spec

Delta relative to the baseline spec [`openspec/specs/health/spec.md`](../../../../specs/health/spec.md). Adds a dedicated readiness endpoint verifying PostgreSQL connectivity while keeping the existing liveness endpoint `GET /api/health` lightweight and independent of database state.

## ADDED

### REQ-HEALTH-04: Public Readiness Endpoint `GET /api/health/ready`
`@alert-cenowy/api` must expose a public `GET /api/health/ready` endpoint (under the global `/api` prefix) that verifies live database connectivity by executing a lightweight `SELECT 1` query through `PrismaService`.

### REQ-HEALTH-05: Readiness Response for a Healthy Database (`200 OK`)
When `SELECT 1` succeeds, `GET /api/health/ready` returns HTTP `200 OK` and a valid JSON payload containing at least:
- readiness status (`'ok'`),
- service name (`'alert-cenowy-api'`),
- ISO 8601 timestamp,
- database dependency status indicating availability (`database: 'up'`).

### REQ-HEALTH-06: Safe Readiness Response for an Unavailable Database (`503 Service Unavailable`)
When the database is unreachable, rejects connections, throws a driver error, or exceeds the `SELECT 1` query timeout, `GET /api/health/ready`:
- returns HTTP `503 Service Unavailable`,
- returns a valid JSON payload indicating unready state and unavailable database (`status: 'error'`, `database: 'down'`),
- **must not leak** any sensitive or internal details: full `DATABASE_URL`, password, DB username, internal host/port, raw PostgreSQL driver messages, or stack traces.

### REQ-HEALTH-07: Independence of Liveness Check `GET /api/health` from Database State
The existing `GET /api/health` endpoint remains a lightweight liveness check with no database access. It must return HTTP `200 OK` and a valid `HealthResponse` (per `REQ-HEALTH-01..03`) both when the database is up and when it is stopped or unreachable.

#### Scenario: Readiness check with a healthy database
- **GIVEN** `@alert-cenowy/api` is running and PostgreSQL responds to `SELECT 1`
- **WHEN** a client sends `GET /api/health/ready`
- **THEN** the server responds with HTTP `200`
- **AND** the response body is valid JSON with readiness status `ok` and `database: "up"`
- **AND** the response includes `service: "alert-cenowy-api"` and a valid ISO 8601 timestamp

#### Scenario: Readiness check when database is unavailable or connection fails
- **GIVEN** `@alert-cenowy/api` is running, but executing `SELECT 1` fails with a connection error (e.g. stopped PostgreSQL container or refused connection)
- **WHEN** a client sends `GET /api/health/ready`
- **THEN** the server responds with HTTP `503`
- **AND** the response body is valid JSON marking the service unready and the database unavailable
- **AND** the response body does not contain `DATABASE_URL`, password, DB username, or stack trace

#### Scenario: Readiness check on database timeout
- **GIVEN** the database does not answer `SELECT 1` within the allowed timeout
- **WHEN** a client sends `GET /api/health/ready`
- **THEN** the server completes the request with HTTP `503` and a safe JSON payload without leaking connection details

#### Scenario: Liveness check stays healthy during database outage
- **GIVEN** `@alert-cenowy/api` is running, but PostgreSQL is unavailable (`SELECT 1` fails)
- **WHEN** a client sends `GET /api/health`
- **THEN** the server still responds with HTTP `200`
- **AND** the response body matches `HealthResponse` (`status: "ok"`, `service: "alert-cenowy-api"`, valid ISO 8601 `timestamp`, non-negative `uptimeSeconds`)

#### Scenario: Readiness endpoint available in Chromium (smoke test)
- **GIVEN** `@alert-cenowy/api` is listening on `localhost` and PostgreSQL is running and healthy
- **WHEN** Chromium navigates to `/api/health/ready`
- **THEN** the page loads with HTTP status `200`
- **AND** the response body contains `alert-cenowy-api` and `"database":"up"`

## MODIFIED

None — existing requirements `REQ-HEALTH-01`, `REQ-HEALTH-02`, and `REQ-HEALTH-03` remain unchanged.

## REMOVED

None.

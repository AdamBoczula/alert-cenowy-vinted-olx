# Health Check — Specyfikacja bazowa

## Domena

Endpoint techniczny weryfikujący dostępność backendu API (`@alert-cenowy/api`). Wykorzystywany przez monitoring, testy smoke (API E2E i Playwright) oraz w przyszłości przez healthcheck w Docker Compose.

## Wymagania

- **REQ-HEALTH-01:** Aplikacja API udostępnia publiczny endpoint `GET /api/health` (prefiks globalny `/api`).
- **REQ-HEALTH-02:** Endpoint zwraca kod HTTP `200 OK` oraz obiekt JSON zgodny z kontraktem `HealthResponse` z `@alert-cenowy/shared`.
- **REQ-HEALTH-03:** Odpowiedź zawiera pola:
  - `status`: stała wartość `'ok'`,
  - `service`: identyfikator `'alert-cenowy-api'`,
  - `timestamp`: aktualny znacznik czasu w formacie ISO 8601,
  - `uptimeSeconds`: nieujemna liczba całkowita sekund działania procesu.
- **REQ-HEALTH-04:** `@alert-cenowy/api` must expose a public `GET /api/health/ready` endpoint (under the global `/api` prefix) that verifies live database connectivity by executing a lightweight `SELECT 1` query through `PrismaService`.
- **REQ-HEALTH-05:** When `SELECT 1` succeeds, `GET /api/health/ready` returns HTTP `200 OK` and a valid JSON payload matching `ReadinessResponse` (`status: 'ok'`, `service: 'alert-cenowy-api'`, ISO 8601 `timestamp`, `database: 'up'`).
- **REQ-HEALTH-06:** When the database is unreachable, rejects connections, throws a driver error, or exceeds the `SELECT 1` query timeout, `GET /api/health/ready` returns HTTP `503 Service Unavailable` with a safe `ReadinessResponse` (`status: 'error'`, `database: 'down'`) and must not leak `DATABASE_URL`, password, DB username, internal host/port, raw driver messages, or stack traces.
- **REQ-HEALTH-07:** The existing `GET /api/health` endpoint remains a lightweight liveness check with no database access and must return HTTP `200 OK` with `HealthResponse` both when the database is up and when it is stopped or unreachable.

## Scenariusze

### Scenariusz 1: Poprawna odpowiedź health check

- **GIVEN** aplikacja `@alert-cenowy/api` jest uruchomiona
- **WHEN** klient wysyła żądanie `GET /api/health`
- **THEN** serwer odpowiada statusem HTTP `200`
- **AND** ciało odpowiedzi jest poprawnym obiektem JSON zawierającym `status: "ok"` oraz `service: "alert-cenowy-api"`
- **AND** `timestamp` parsuje się jako poprawna data ISO 8601
- **AND** `uptimeSeconds` jest liczbą

### Scenariusz 2: Dostępność w przeglądarce (smoke test)

- **GIVEN** aplikacja `@alert-cenowy/api` nasłuchuje na `localhost`
- **WHEN** przeglądarka Chromium otwiera `/api/health`
- **THEN** strona ładuje się ze statusem `200`
- **AND** w treści widoczne są `"status":"ok"` oraz `"service":"alert-cenowy-api"`

### Scenario 3: Readiness check with a healthy database
- **GIVEN** `@alert-cenowy/api` is running and PostgreSQL responds to `SELECT 1`
- **WHEN** a client sends `GET /api/health/ready`
- **THEN** the server responds with HTTP `200`
- **AND** the response body is valid JSON with readiness status `ok` and `database: "up"`
- **AND** the response includes `service: "alert-cenowy-api"` and a valid ISO 8601 timestamp

### Scenario 4: Readiness check when database is unavailable or connection fails
- **GIVEN** `@alert-cenowy/api` is running, but executing `SELECT 1` fails with a connection error (e.g. stopped PostgreSQL container or refused connection)
- **WHEN** a client sends `GET /api/health/ready`
- **THEN** the server responds with HTTP `503`
- **AND** the response body is valid JSON marking the service unready and the database unavailable
- **AND** the response body does not contain `DATABASE_URL`, password, DB username, or stack trace

### Scenario 5: Readiness check on database timeout
- **GIVEN** the database does not answer `SELECT 1` within the allowed timeout
- **WHEN** a client sends `GET /api/health/ready`
- **THEN** the server completes the request with HTTP `503` and a safe JSON payload without leaking connection details

### Scenario 6: Liveness check stays healthy during database outage
- **GIVEN** `@alert-cenowy/api` is running, but PostgreSQL is unavailable (`SELECT 1` fails)
- **WHEN** a client sends `GET /api/health`
- **THEN** the server still responds with HTTP `200`
- **AND** the response body matches `HealthResponse` (`status: "ok"`, `service: "alert-cenowy-api"`, valid ISO 8601 `timestamp`, non-negative `uptimeSeconds`)

### Scenario 7: Readiness endpoint available in Chromium (smoke test)
- **GIVEN** `@alert-cenowy/api` is listening on `localhost` and PostgreSQL is running and healthy
- **WHEN** Chromium navigates to `/api/health/ready`
- **THEN** the page loads with HTTP status `200`
- **AND** the response body contains `alert-cenowy-api` and `"database":"up"`

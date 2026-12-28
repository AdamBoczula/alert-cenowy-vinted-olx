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

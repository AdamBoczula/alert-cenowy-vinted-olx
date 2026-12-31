# Raport QA: Dokumentacja Swagger (OpenAPI) i podpięcie MCP do DBeavera (`add-swagger-and-dbeaver-mcp`)

- **Data:** 2026-12-29
- **Środowisko:** Linux Mint, Node `v24.24.0`, npm `11.21.3`, PostgreSQL w kontenerze `alert-cenowy-postgres` (`127.0.0.1:5432`, `healthy`), Chromium `Playwright` (`1440x900`)
- **Tymczasowy adres API na czas QA:** `http://localhost:3105` (`node apps/api/dist/main.js`, uruchomiony z `NODE_ENV=development`, `SWAGGER_ENABLED=true`, `AUTH_COOKIE_SECURE=false`, `CORS_ORIGIN=http://localhost:5173`, `DATABASE_URL` pobrany wyłącznie w pamięci procesu z `.env` bez wypisywania oraz syntetyczne, jednorazowe sekrety JWT wygenerowane losowo na czas sesji QA; serwer zatrzymany po testach, port `3105` wolny)
- **Zakres:** zadania `T-4.1` i `T-4.2` z [tasks.md](./tasks.md) (delta spec: [specs/api-docs/spec.md](./specs/api-docs/spec.md), [specs/database-mcp/spec.md](./specs/database-mcp/spec.md))
- **Werdykt końcowy QA:**
  - **Swagger / OpenAPI (`REQ-DOCS-01`..`REQ-DOCS-08`):** **`PASS`** *(z 3 drobnymi, nieblokującymi obserwacjami dot. przykładów i escapowania `<placeholder>` w opisach OpenAPI — szczegóły niżej)*
  - **Database MCP (`REQ-MCP-01`..`REQ-MCP-07`):** **`PASS`** *(wszystkie wymagania zweryfikowane na żywo przez `dbeaver-mcp-server@1.3.0` na połączeniu PostgreSQL `PostgreSQL@localhost` / `alert_cenowy` dodanym przez użytkownika w DBeaverze Community `26.3.0` Flatpak; odczyt tabel `users`, `watchers`, `refresh_tokens`, `_prisma_migrations` oraz blokada `DELETE` w trybie `DBEAVER_READ_ONLY=true` potwierdzone)*

---

## Tabela pokrycia wymagań — API Docs (`REQ-DOCS-01`..`REQ-DOCS-08`)

| Wymaganie | Scenariusz / Zakres | Werdykt | Dowód | Uwagi |
| --- | --- | --- | --- | --- |
| `REQ-DOCS-01` | Udostępnienie `/api/docs` (`200 text/html`), `/api/docs-json` (`200 application/json`, OpenAPI `3.0.0`), tytuł `Alert Cenowy API`, wersja `0.1.0`, opis po polsku, tagi `health` i `auth`, `Authorize`, wszystkie `7` ścieżek bez duplikatu `/api/api/` | **PASS** | [01-swagger-overview.png](./test-evidence/01-swagger-overview.png) | Brak błędów `console.error` i `pageerror` przy ładowaniu strony. Tytuł karty: `Alert Cenowy API — Swagger UI`. Ścieżki: `/api/health`, `/api/health/ready`, `/api/auth/register`, `/api/auth/login`, `/api/auth/refresh`, `/api/auth/logout`, `/api/auth/me`. |
| `REQ-DOCS-02` | Flaga `SWAGGER_ENABLED` i wpis w `.env.example` | **PASS** | `.env.example`, testy automatyczne (`T-1.2`, `T-3.2`) | Na żywej instancji QA `SWAGGER_ENABLED=true` wystawiło `/api/docs` i `/api/docs-json` (`200`). W `.env.example` udokumentowano domyślne zachowanie (`true` poza `production`, `false` w `production`). |
| `REQ-DOCS-03` | Dokumentacja i wywołanie modułu `health` (`GET /api/health` -> `200`, `GET /api/health/ready` -> `200` i `503`, publiczne — brak `security`) | **PASS** | [03-swagger-health-200.png](./test-evidence/03-swagger-health-200.png) | `GET /api/health` z UI zwróciło `200 OK` (`status: "ok"`, `service: "alert-cenowy-api"`, `timestamp`, `uptimeSeconds: 2`). `/api/health/ready` w `/api/docs-json` dokumentuje `200` oraz `503`. |
| `REQ-DOCS-04` | Dokumentacja i kontrakty `auth` (`register`, `login`, `refresh`, `logout`, `me`), brak `requestBody` dla `refresh`/`logout`, brak pól `password`/`passwordHash`/`refreshToken` w schematach odpowiedzi, opisy `Set-Cookie` | **PASS** *(obs. UX #1, #2)* | [01-swagger-overview.png](./test-evidence/01-swagger-overview.png), [07-swagger-register-409-doc.png](./test-evidence/07-swagger-register-409-doc.png) | `AuthResponseDto` ma wyłącznie `user`, `accessToken`; `AuthUserDto` ma wyłącznie `id`, `email`, `createdAt`. `refresh` i `logout` nie mają `requestBody`. Zauważono drobne usterki prezentacyjne: mylący przykład `ApiErrorResponseDto` dla `409`/`400` oraz przycięte tagi `<jwt>` / `<ttlSeconds>` / `<accessToken>` w opisach HTML/Markdown Swagger UI. |
| `REQ-DOCS-05` | Okno `Authorize` (schematy `bearer` oraz informacyjny `refresh_token`), `GET /api/auth/me` bez tokena (`401`) oraz z `Bearer` (`200`), trwałość po `page.reload()` (`persistAuthorization: true`) | **PASS** *(obs. UX #2)* | [02-swagger-authorize-modal.png](./test-evidence/02-swagger-authorize-modal.png), [04-swagger-me-401.png](./test-evidence/04-swagger-me-401.png), [05-swagger-me-200-authorized.png](./test-evidence/05-swagger-me-200-authorized.png) | `GET /api/auth/me` bez tokena zwróciło `401`. Po rejestracji i wklejeniu `accessToken` w `Authorize` (`bearer`) zwróciło `200` z mailem konta testowego; po `page.reload()` ponowne wywołanie nadal wysłało nagłówek `Authorization: Bearer ...` i zwróciło `200`. Endpointy publiczne nie wymagają `bearer`. |
| `REQ-DOCS-06` | Przepływ `HttpOnly` cookie `refresh_token`: `register` (`201`) → brak w `document.cookie`, obecne w `context.cookies()` (`httpOnly: true`, `sameSite: 'Strict'`, `path: '/api/auth'`, `secure: false`) → `refresh` (`200` + rotacja, brak body) → `logout` (`204`, usunięcie cookie) → ponowne `refresh` (`401`) | **PASS** | [01-swagger-overview.png](./test-evidence/01-swagger-overview.png), [06-swagger-refresh-and-logout.png](./test-evidence/06-swagger-refresh-and-logout.png) | W widoku głównym obecna pełna notatka o `HttpOnly`, `SameSite=Strict`, `Path=/api/auth` i `AUTH_COOKIE_SECURE=false`. `document.cookie` było puste (`""`). `refresh` (`200`, `postData: null`) zrotował wartość ciasteczka; `logout` (`204`) usunął ciasteczko; kolejne `refresh` zwróciło `401`. |
| `REQ-DOCS-07` | Separacja zależności i zgodność z NestJS 11 | **PASS** | `apps/api/package.json`, `packages/shared/package.json` | `apps/api/package.json` używa `@nestjs/swagger: "^11.4.8"` i `swagger-ui-express: "^5.0.1"`. `packages/shared/package.json` nie zawiera żadnych pakietów NestJS ani Swaggera. |
| `REQ-DOCS-08` | Bezpieczeństwo dokumentacji, brak wycieków w `/api/docs-json` i logach API, brak pozostałości danych QA | **PASS** | Audyt w sesji QA (wyróżnik `secretsLeaked: false`) | W `/api/docs-json` oraz logach serwera: `0` trafień dla syntetycznych sekretów JWT, `DATABASE_URL`, hasła testowego i surowych tokenów JWT. Po zakończeniu testu usunięto konto `qa-swagger-*` (`CLEANUP_DELETED=1`, `REMAINING_QA_SWAGGER=0`). |

---

## Tabela pokrycia wymagań — Database MCP (`REQ-MCP-01`..`REQ-MCP-07`)

| Wymaganie | Scenariusz / Zakres | Werdykt | Uwagi |
| --- | --- | --- | --- |
| `REQ-MCP-01` | Wybór zewnętrznego serwera MCP dla DBeaver Community `26.3.0` (Flatpak) bez portu `8976` DBeaver PRO | **PASS** | Zweryfikowany smoke check `dbeaver-mcp-server@1.3.0` (`INIT_OK`, `13` narzędzi MCP: `list_connections`, `list_tables`, `execute_query`, `get_table_schema`, itp.). Brak zależności od płatnego portu `8976`. |
| `REQ-MCP-02` | Bezpieczna edycja globalnego `mcp_config.json` z wcześniejszym backupem | **PASS** | Potwierdzono obecność kopii zapasowej `/home/adam/.gemini/config/mcp_config.json.bak-2026-12-29` (`1617` B) obok zaktualizowanego `mcp_config.json` (`2040` B). Zawartość plików i tokeny innych serwerów nie były odczytywane ani wypisywane. |
| `REQ-MCP-03` | Konfiguracja `dbeaver-mcp-server` w trybie *read-only* z Node `v24.24.0` i workspace Flatpak | **PASS** | Zweryfikowany smoke check zgłosił `Read-only mode enabled: write operations are disabled` i poprawnie czyta workspace Flatpak `/home/adam/.var/app/io.dbeaver.DBeaverCommunity/data/DBeaverData/workspace6`. Aktywne narzędzie MCP `list_connections` zwróciło odpowiedź z poziomu Antigravity (`13` narzędzi). |
| `REQ-MCP-04` | Połączenie `alert_cenowy` (`127.0.0.1:5432`) w DBeaver Community obok przykładowego SQLite | **PASS** | W `data-sources.json` (Flatpak `workspace6`) obok `DBeaver Sample Database (SQLite)` istnieje połączenie `PostgreSQL@localhost` (`id`: `postgres-jdbc-1a2c0a4d55b-61345e905d4b40f0`, `localhost:5432`, baza `alert_cenowy`). `list_connections` przez `dbeaver-mcp-server@1.3.0` zwraca oba połączenia. |
| `REQ-MCP-05` | Weryfikacja odczytu tabel `users`, `watchers`, `refresh_tokens` oraz blokady zapisu (*read-only*) na PostgreSQL | **PASS** | Zweryfikowane na żywo przez `dbeaver-mcp-server@1.3.0` (`DBEAVER_READ_ONLY=true`): `list_tables` zwróciło wszystkie `4` tabele schematu `public` (`_prisma_migrations`, `refresh_tokens`, `users`, `watchers`); `execute_query` (`SELECT COUNT(*)`) wykonało się w `19 ms` (`0 / 0 / 0`); próba `DELETE FROM "users" WHERE 1=0` została odrzucona (`MCP error -32602: Only read-only queries (SELECT, EXPLAIN, SHOW, DESCRIBE) are allowed in read-only mode.`). Brak wypisywania haseł, tokenów czy `credentials-config.json`. |
| `REQ-MCP-06` | Dokumentacja `docs/dbeaver-mcp.md` w repozytorium i higiena sekretów | **PASS** | Dokument zawiera wyjaśnienie Community vs PRO, ścieżkę Flatpak, procedurę backupu, konfigurację read-only, mapowanie `@@map` (`users`, `watchers`, `refresh_tokens`), troubleshooting oraz alternatywę `@bytebase/dbhub`. Skan `grep` potwierdził brak `postgres://`, `postgresql://`, `eyJ...`, `JWT_*_SECRET` (`DOC_NO_SECRETS=OK`). |
| `REQ-MCP-07` | Niezależność aplikacji `@alert-cenowy/api`, `packages/shared` i `npm run guardrails` od DBeavera/MCP | **PASS** | Brak zależności DBeaver/MCP w `apps/api/package.json` oraz `packages/shared/package.json`. Testy QA Swagger UI przeszły bez połączenia `alert_cenowy` w DBeaverze. |

---

## Wykryte błędy i obserwacje (UX / konsola / dokumentacja)

### Defekty blokujące
- **Brak.**

### Drobne obserwacje nieblokujące (rekomendowane do rozważenia w Code Review)

1. **Mylący przykład `ApiErrorResponseDto` dla odpowiedzi `409` i `400` (`REQ-DOCS-04`):**
   - **Gdzie:** `apps/api/src/common/dto/api-error-response.dto.ts` oraz `POST /api/auth/register` (`400`, `409`) w `auth.controller.ts`.
   - **Reprodukcja:** otwórz `/api/docs` → rozwiń `POST /api/auth/register` → sekcja **Responses** (`409` i `400`).
   - **Stan faktyczny:** obie odpowiedzi pokazują ten sam twardo wpisany przykład z DTO:
     `{ "statusCode": 400, "message": "Invalid credentials", "error": "Bad Request" }` — mylące zwłaszcza przy `409 Conflict` (duplikat e-maila), jak na [07-swagger-register-409-doc.png](./test-evidence/07-swagger-register-409-doc.png).
   - **Sugestia:** usunąć konkretny `statusCode: 400` / `'Invalid credentials'` z globalnego `ApiErrorResponseDto` lub podać kontekstowe `example` / `schema` dla poszczególnych kodów (`400`, `401`, `409`).

2. **Wycinanie placeholderów `<...>` w opisach HTML/Markdown Swagger UI (`REQ-DOCS-04`, `REQ-DOCS-05`):**
   - **Gdzie:** `apps/api/src/modules/auth/auth.controller.ts` (`SET_COOKIE_HEADER_DOC` oraz opis `GET /api/auth/me`).
   - **Reprodukcja:** otwórz `/api/docs` → rozwiń `GET /api/auth/me` lub `POST /api/auth/register` (sekcja nagłówka `Set-Cookie`).
   - **Stan faktyczny:**
     - `Authorization: Bearer <accessToken>` renderuje się jako **`Authorization: Bearer .`** ([04-swagger-me-401.png](./test-evidence/04-swagger-me-401.png), [05-swagger-me-200-authorized.png](./test-evidence/05-swagger-me-200-authorized.png)).
     - `refresh_token=<jwt>; Max-Age=<ttlSeconds>` w opisie `Set-Cookie` renderuje się jako **`refresh_token=; Max-Age=;`** ([07-swagger-register-409-doc.png](./test-evidence/07-swagger-register-409-doc.png)), bo parser Markdown/HTML Swagger UI traktuje `<jwt>`, `<ttlSeconds>` i `<accessToken>` jako nieznane znaczniki HTML i je usuwa. (Kolumna `Example:` obok renderuje `<jwt>` poprawnie.)
   - **Sugestia:** ująć placeholdery w backticki (`` `<accessToken>` ``, `` `<jwt>` ``, `` `<ttlSeconds>` ``) lub wyescapować znaki `<` / `>`.

3. **Komunikaty w konsoli przeglądarki podczas interakcji ze Swagger UI (informacyjne):**
   - Przy samym ładowaniu `/api/docs`: **`0`** błędów `console.error` i **`0`** `pageerror`.
   - Podczas całego scenariusza:
     - 2× `Failed to load resource: the server responded with a status of 401 (Unauthorized)` — wywołane **celowo** przez testy negatywne (`GET /api/auth/me` bez tokena oraz `POST /api/auth/refresh` po wylogowaniu).
     - 1× `Deprecated: escaping deep link whitespace with '_' is unsupported and will be removed in a future 5.x release. Use '%20' instead.` — wewnętrzne ostrzeżenie `swagger-ui` (nie wpływa na działanie UI).

---

## Zestawienie dowodów (`test-evidence/`)

- [01-swagger-overview.png](./test-evidence/01-swagger-overview.png) — pełny widok `/api/docs`: tytuł `Alert Cenowy API 0.1.0`, opis po polsku z instrukcją i notatką o `HttpOnly` / `SameSite=Strict` / `Path=/api/auth` / `AUTH_COOKIE_SECURE=false`, przycisk `Authorize`, tagi `health` i `auth`, sekcja `Schemas`.
- [02-swagger-authorize-modal.png](./test-evidence/02-swagger-authorize-modal.png) — modal `Authorize` ze schematami `bearer (http, Bearer)` i informacyjnym `refresh_token (apiKey, cookie)` (puste pola wejściowe, zero sekretów).
- [03-swagger-health-200.png](./test-evidence/03-swagger-health-200.png) — wykonanie `GET /api/health` (`200 OK`) z poziomu Swagger UI.
- [04-swagger-me-401.png](./test-evidence/04-swagger-me-401.png) — wykonanie `GET /api/auth/me` bez autoryzacji (`401 Unauthorized`; widoczne także wycięte `<accessToken>` w opisie).
- [05-swagger-me-200-authorized.png](./test-evidence/05-swagger-me-200-authorized.png) — wykonanie `GET /api/auth/me` (`200 OK`) **po** `page.reload()` (`persistAuthorization: true`). *(Widoczny w bloku `Curl` token JWT jest jednorazowym, wygasłym/unieważnionym tokenem testowym podpisanym losowym kluczem tymczasowej instancji `localhost:3105` dla usuniętego już konta `qa-swagger-*` — brak jakichkolwiek danych lub sekretów z `.env`.)*
- [06-swagger-refresh-and-logout.png](./test-evidence/06-swagger-refresh-and-logout.png) — `POST /api/auth/refresh` zwracający `401 Unauthorized` po wykonaniu `POST /api/auth/logout` (`204 No Content`) i usunięciu ciasteczka `refresh_token` *(poprzedzający `refresh` `200` z rotacją ciasteczka i `logout` `204` zostały zweryfikowane w tej samej sesji Playwright bezpośrednio przed zrzutem)*.
- [07-swagger-register-409-doc.png](./test-evidence/07-swagger-register-409-doc.png) — dokumentacja odpowiedzi `POST /api/auth/register` (`400`, `409` oraz nagłówek `Set-Cookie`), dokumentująca obserwacje UX #1 (`ApiErrorResponseDto`) i #2 (`<jwt>`, `<ttlSeconds>`).

---

## Higiena i sprzątanie po QA

- Tymczasowy proces API (`PORT=3105`) zatrzymany (`PORT_3105_FREE=OK`).
- Konto testowe usunięte z PostgreSQL (`CLEANUP_DELETED=1`, `REMAINING_QA_SWAGGER=0`).
- Zero modyfikacji w `apps/`, `packages/`, `e2e/`, `mcp_config.json` oraz `openspec/changes/add-jwt-auth/`.
- Zero haseł, sekretów JWT, `password_hash`, `token_hash` ani zawartości `mcp_config.json` w raporcie i dowodach.

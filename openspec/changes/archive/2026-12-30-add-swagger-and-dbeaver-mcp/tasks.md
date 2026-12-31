# Tasks: Dokumentacja Swagger (OpenAPI) i podpięcie MCP do DBeavera (`add-swagger-and-dbeaver-mcp`)

Plan implementacji **Etapu 4.5** na podstawie [proposal.md](./proposal.md), [specs/api-docs/spec.md](./specs/api-docs/spec.md), [specs/database-mcp/spec.md](./specs/database-mcp/spec.md) oraz [design.md](./design.md).

> **Uwagi ogólne dla zespołu (granice zmiany):**
> - **Zero zmian** w `packages/shared/` (`@alert-cenowy/shared` pozostaje bez `@nestjs/swagger` i pakietów NestJS).
> - **Zero zmian** w plikach niezarchiwizowanej zmiany `add-jwt-auth` oraz w `apps/api/src/configure-app.ts`, `apps/api/src/configure-app.spec.ts`, `apps/api/src/app.module.ts`, `apps/api/src/modules/auth/auth.config.ts`, `auth.service.ts`, `health.service.ts`, `utils/refresh-token-cookie.ts`, `guards/`, `decorators/` i `prisma/`.
> - **Fizyczne nazwy tabel PostgreSQL (`@@map`):** w `apps/api/prisma/schema.prisma` modele Prisma `User`, `Watcher`, `RefreshToken` mapują się na tabele `users`, `watchers`, `refresh_tokens` (plus techniczna `_prisma_migrations`). W surowych zapytaniach SQL przez MCP używamy nazw fizycznych.
> - **Ciasteczko `refresh_token`:** rzeczywisty kod (`refresh-token-cookie.ts`) ustawia `HttpOnly`, **`SameSite=Strict`**, `Path=/api/auth`, `Secure` (sterowane przez `AUTH_COOKIE_SECURE`). Dokumentacja OpenAPI i opisy w Swagger UI muszą dokładnie odzwierciedlać ten stan.
> - **ESLint (`recommendedTypeChecked`):** obowiązuje w `apps/api/src/**/*.ts` (brak `any`, pełne typowanie m.in. w `requestInterceptor`).
> - **Bezpieczeństwo sekretów:** zero prawdziwych haseł, sekretów JWT, wartości `DATABASE_URL` ani tokenów z `mcp_config.json` w kodzie, dokumentacji, testach, logach i raportach.
> - **Testy jednostkowe (`*.spec.ts`)** powstają razem z kodem produkcyjnym.

---

## 1. Backend — Swagger / OpenAPI (`apps/api`, `.env.example`) + testy jednostkowe (Jest)

- [x] **T-1.1** (`backend-implementer`) Zainstalować `@nestjs/swagger@^11.4.8` (linia v11 zgodna z `@nestjs/core: ^11.0.0`, **nie** v12) oraz `swagger-ui-express` wyłącznie w `apps/api/package.json` (bez modyfikowania `packages/shared/package.json`), a następnie uruchomić `npm run audit`. **Pliki:** `apps/api/package.json`, `package-lock.json`. **Oczekiwany wynik:** obie zależności zainstalowane wyłącznie w `apps/api`; `packages/shared/package.json` nietknięty; `npm run audit` przechodzi bez naruszania progów (`high` / `--omit=dev moderate`). W razie podatności przejściowej rozwiązać przez `overrides` w root `package.json` lub zatrzymać się i zgłosić Koordynatorowi. *(REQ-DOCS-07, REQ-DOCS-08)*
- [x] **T-1.2** (`backend-implementer`) Utworzyć `apps/api/src/swagger.config.ts` ze stałymi (`SWAGGER_DOCS_PATH = 'docs'`, `SWAGGER_JSON_PATH = 'docs-json'`, `SWAGGER_BEARER_SECURITY_NAME = 'bearer'`, `SWAGGER_COOKIE_SECURITY_NAME = 'refresh_token'`) oraz funkcją `isSwaggerEnabled(env)` / `parseSwaggerConfig` realizującą regułę:
  - brak / pusta wartość `SWAGGER_ENABLED`: `true` dla `NODE_ENV !== 'production'`, `false` dla `NODE_ENV === 'production'`,
  - `'true'` (po `trim()`) → `true`, `'false'` (po `trim()`) → `false`,
  - każda inna wartość (np. `'yes'`, `'123'`, `'1'`) → wyjątek `Error('SWAGGER_ENABLED must be either "true" or "false"')` (*fail-fast*, spójnie z `auth.config.ts`).
  Razem z kodem utworzyć testy jednostkowe `apps/api/src/swagger.config.spec.ts` pokrywające `NODE_ENV` = `development` / `test` / `undefined` / `production`, jawne `SWAGGER_ENABLED=true|false`, trimowanie spacji oraz rzucanie `Error` dla niepoprawnych wartości. **Pliki:** `apps/api/src/swagger.config.ts`, `apps/api/src/swagger.config.spec.ts`. *(REQ-DOCS-02)*
- [x] **T-1.3** (`backend-implementer`) Utworzyć klasy DTO odpowiedzi oraz wspólny DTO błędu z jawnymi dekoratorami `@ApiProperty` / `@ApiPropertyOptional` (bez pluginu CLI `nest-cli.json`):
  - `apps/api/src/common/dto/api-error-response.dto.ts` — `ApiErrorResponseDto` (`statusCode`, `message` jako `oneOf` string lub `string[]`, opcjonalny `error`),
  - `apps/api/src/modules/health/dto/health-response.dto.ts` — `HealthResponseDto implements HealthResponse` (`status: 'ok'`, `service`, `timestamp` `date-time`, `uptimeSeconds` `minimum: 0`) oraz `ReadinessResponseDto implements ReadinessResponse` (`status: 'ok' | 'error'`, `service`, `timestamp` `date-time`, `database: 'up' | 'down'`),
  - `apps/api/src/modules/auth/dto/auth-response.dto.ts` — `AuthUserDto implements AuthUser` (`id` `uuid`, `email` `email`, `createdAt` `date-time`) oraz `AuthResponseDto implements AuthResponse` (`user: AuthUserDto`, `accessToken` z syntetycznym przykładem bez prawdziwych sekretów).
  **Oczekiwany wynik:** pełna zgodność typów z `@alert-cenowy/shared`, zero pól `password`, `passwordHash` i `refreshToken` w schematach odpowiedzi, brak `any`. *(REQ-DOCS-03, REQ-DOCS-04, REQ-DOCS-07, REQ-DOCS-08)*
- [x] **T-1.4** (`backend-implementer`) Dodać jawne dekoratory `@ApiProperty` do istniejących DTO żądań `RegisterDto` i `LoginDto` — **bez** zmiany istniejących dekoratorów `class-validator` i `class-transformer` (zachować `trim().toLowerCase()` na `email` i brak `trim()` na `password`, użyć stałych `AUTH_EMAIL_MAX_LENGTH`, `AUTH_PASSWORD_MIN_LENGTH`, `AUTH_PASSWORD_MAX_LENGTH` oraz syntetycznych przykładów typu `user@example.com` / `BezpieczneHaslo123`). **Pliki:** `apps/api/src/modules/auth/dto/register.dto.ts`, `apps/api/src/modules/auth/dto/login.dto.ts`. **Oczekiwany wynik:** poprawne metadane OpenAPI (`format: 'email'`, `format: 'password'`, `minLength`, `maxLength`); wszystkie istniejące testy w `auth-dtos.spec.ts` przechodzą bez zmian. *(REQ-DOCS-04, REQ-DOCS-08)*
- [x] **T-1.5** (`backend-implementer`) Dodać dekoratory OpenAPI na `HealthController` (`@ApiTags('health')`, `@ApiOperation`, `@ApiOkResponse` z `HealthResponseDto` dla `GET /api/health`, oraz `@ApiOkResponse` `200` `database: 'up'` i `@ApiResponse({ status: 503 })` `database: 'down'` z `ReadinessResponseDto` dla `GET /api/health/ready`, oba publiczne — bez `@ApiBearerAuth`). **Plik:** `apps/api/src/modules/health/health.controller.ts`. **Oczekiwany wynik:** oba endpointy są przypisane do tagu `health`, nie wymagają `bearer` i dokumentują statusy `200` oraz `503`. *(REQ-DOCS-01, REQ-DOCS-03, REQ-DOCS-05)*
- [x] **T-1.6** (`backend-implementer`) Dodać dekoratory OpenAPI na `AuthController` (`@ApiTags('auth')`, `@ApiOperation`, `@Api*Response`, `@ApiBearerAuth('bearer')`, `@ApiCookieAuth('refresh_token')`) — **bez** zmiany logiki, kodów HTTP ani guardów:
  - `POST /api/auth/register`: `201` (`AuthResponseDto` + nagłówek `Set-Cookie` z opisem `HttpOnly`, `SameSite=Strict`, `Path=/api/auth`, `Max-Age` `7d`, `Secure` wg `AUTH_COOKIE_SECURE`), `400` i `409` (`ApiErrorResponseDto`),
  - `POST /api/auth/login`: `200` (`AuthResponseDto` + `Set-Cookie`), `400` i `401` (`ApiErrorResponseDto`, generyczny komunikat),
  - `POST /api/auth/refresh`: `@ApiCookieAuth('refresh_token')`, **brak `requestBody`**, jawny opis automatycznego ciasteczka `HttpOnly` (`SameSite=Strict`, `Path=/api/auth`, lokalnie `AUTH_COOKIE_SECURE=false`), `200` (`AuthResponseDto` + rotacja `Set-Cookie`), `401` (`ApiErrorResponseDto` + czyszczenie ciasteczka),
  - `POST /api/auth/logout`: `@ApiCookieAuth('refresh_token')`, **brak `requestBody`**, jawny opis idempotentności i automatycznego czyszczenia `HttpOnly` cookie, `204` (puste body + `Set-Cookie`),
  - `GET /api/auth/me`: `@ApiBearerAuth('bearer')`, `200` (`AuthUserDto`), `401` (`ApiErrorResponseDto`).
  Używać stałych `REFRESH_TOKEN_COOKIE_NAME` i `REFRESH_TOKEN_COOKIE_PATH` importowanych z `./utils/refresh-token-cookie`. **Plik:** `apps/api/src/modules/auth/auth.controller.ts`. **Oczekiwany wynik:** wszystkie 5 endpointów `auth` udokumentowane zgodnie z rzeczywistym kodem; istniejące testy w `auth.controller.spec.ts` przechodzą bez regresji. *(REQ-DOCS-01, REQ-DOCS-04, REQ-DOCS-05, REQ-DOCS-06, REQ-DOCS-08)*
- [x] **T-1.7** (`backend-implementer`) Utworzyć `apps/api/src/swagger.ts` eksportujący `createOpenApiDocument(app)` oraz `setupSwagger(app): boolean`:
  - pobiera `ConfigService` z `app.get(ConfigService)` i sprawdza `isSwaggerEnabled` (gdy `false` → zwraca `false` bez wywoływania `SwaggerModule`),
  - `DocumentBuilder`: `title: 'Alert Cenowy API'`, `version: '0.1.0'`, opis po polsku z instrukcją przepływu `register`/`login` → `Authorize (bearer)` → `GET /api/auth/me` → `POST /api/auth/refresh` → `POST /api/auth/logout` oraz notatką o `HttpOnly`, `SameSite=Strict`, `Path=/api/auth` i `AUTH_COOKIE_SECURE=false` lokalnie po HTTP; tagi `health` i `auth`; **brak `.addServer('/api')`**; schematy `addBearerAuth(..., 'bearer')` i `addCookieAuth(REFRESH_TOKEN_COOKIE_NAME, { type: 'apiKey', in: 'cookie', ... }, 'refresh_token')`,
  - `SwaggerModule.setup(SWAGGER_DOCS_PATH, app, document, { useGlobalPrefix: true, jsonDocumentUrl: SWAGGER_JSON_PATH, customSiteTitle: 'Alert Cenowy API — Swagger UI', swaggerOptions: { persistAuthorization: true, withCredentials: true, requestInterceptor } })`, gdzie `requestInterceptor` jest czystą funkcją bez domknięć i z lokalnym interfejsem TS `SwaggerRequest { credentials?: string }` (ustawia `req.credentials = 'include'`, zero `any`).
  Razem z kodem utworzyć testy jednostkowe `apps/api/src/swagger.spec.ts` (szpiegujące `SwaggerModule.createDocument` / `SwaggerModule.setup` przez `jest.spyOn`): gdy `SWAGGER_ENABLED=false` → zwraca `false` i nie dotyka `SwaggerModule`; gdy `SWAGGER_ENABLED` jest niepoprawne → propaguje `Error`. **Pliki:** `apps/api/src/swagger.ts`, `apps/api/src/swagger.spec.ts`. *(REQ-DOCS-01, REQ-DOCS-02, REQ-DOCS-05, REQ-DOCS-06)*
- [x] **T-1.8** (`backend-implementer`) Podłączyć `setupSwagger(app)` w `apps/api/src/main.ts` bezpośrednio **po** `configureApp(app)` oraz zalogować adres `http://localhost:${port}/api/docs` tylko wtedy, gdy `setupSwagger(app)` zwróci `true`. **Zero zmian** w `configure-app.ts` i `configure-app.spec.ts`. **Plik:** `apps/api/src/main.ts`. **Oczekiwany wynik:** przy domyślnym uruchomieniu dev API serwuje `/api/docs` i `/api/docs-json` pod globalnym prefiksem `/api`. *(REQ-DOCS-01, REQ-DOCS-02, REQ-DOCS-08)*
- [x] **T-1.9** (`backend-implementer`) Zaktualizować `.env.example`, dopisując udokumentowaną zmienną `SWAGGER_ENABLED=true` z komentarzem o wartościach domyślnych (`true` gdy `NODE_ENV !== 'production'`, `false` gdy `NODE_ENV === 'production'`). **Plik:** `.env.example`. **Oczekiwany wynik:** brak sekretów; jasna informacja o fladze `SWAGGER_ENABLED`. *(REQ-DOCS-02)*
- [x] **T-1.10** (`backend-implementer`) Zweryfikować backend lokalnie poleceniem `npm run lint && npm run format:check && npm run build:api && npm run test:api`. **Oczekiwany wynik:** zero błędów ESLint/Prettier, czysty build NestJS i 100% zielonych testów jednostkowych (nowych i istniejących, w tym `configure-app.spec.ts`, `health.*.spec.ts`, `auth.*.spec.ts`). *(REQ-DOCS-01..REQ-DOCS-08)*

---

## 2. Dokumentacja i konfiguracja lokalna MCP dla DBeaver Community (`docs/dbeaver-mcp.md`, `~/.gemini/config/mcp_config.json`)

- [x] **T-2.1** (`backend-implementer`) Utworzyć dokumentację `docs/dbeaver-mcp.md` (po polsku, **wyłącznie z placeholderami**, zero haseł/tokenów/`DATABASE_URL` z `.env` lub `mcp_config.json`), zawierającą:
  - wyjaśnienie różnicy **DBeaver Community `26.3.0` (Flatpak)** vs **DBeaver PRO** (brak wbudowanego portu Streamable HTTP `8976` w Community),
  - ścieżkę workspace Flatpak: `/home/adam/.var/app/io.dbeaver.DBeaverCommunity/data/DBeaverData/workspace6`,
  - instrukcję ręcznego dodania połączenia PostgreSQL `alert_cenowy` (`127.0.0.1:5432`, baza `alert_cenowy`, poświadczenia wg lokalnego `.env`, opcjonalnie *Read-only connection*), bez konieczności usuwania przykładowego SQLite,
  - procedurę backupu `mcp_config.json.bak-YYYY-MM-DD` oraz przykładową konfigurację `dbeaver-mcp-server@1.3.0` (`PATH` do Node `v24.24.0`, `DBEAVER_WORKSPACE`, `DBEAVER_READ_ONLY=true`),
  - mapowanie modeli Prisma na fizyczne nazwy tabel PostgreSQL (`User` → `users`, `Watcher` → `watchers`, `RefreshToken` → `refresh_tokens`, plus `_prisma_migrations`) oraz przykładowe bezpieczne zapytania `SELECT COUNT(*)` i test blokady zapisu,
  - sekcję **Troubleshooting** (brak `npx` w `PATH` dla Node 24 z NVM, brak `alert_cenowy` w `data-sources.json`, zatrzymany kontener `alert-cenowy-postgres`, ścieżka/uprawnienia Flatpak, nieprzeładowana lista MCP po edycji configu),
  - krótką wzmiankę o alternatywie `@bytebase/dbhub` (`v2.9.0`, tryb read-only) na wypadek problemu z odczytem zaszyfrowanego hasła z DBeavera `26.3.0`.
  **Plik:** `docs/dbeaver-mcp.md`. *(REQ-MCP-01, REQ-MCP-04, REQ-MCP-05, REQ-MCP-06)*
- [x] **T-2.2** (`koordynator`) Wykonać obowiązkową kopię zapasową globalnej konfiguracji MCP **przed** jakąkolwiek jej edycją: `cp /home/adam/.gemini/config/mcp_config.json "/home/adam/.gemini/config/mcp_config.json.bak-$(date +%F)"` oraz sprawdzić istnienie pliku kopii (nie wypisując zawartości tokenów). **Plik:** `/home/adam/.gemini/config/mcp_config.json.bak-YYYY-MM-DD`. *(REQ-MCP-02)*
- [x] **T-2.3** (`koordynator`) Dopisać wyłącznie nowy wpis `dbeaver` wewnątrz `mcpServers` w `/home/adam/.gemini/config/mcp_config.json` (zgodnie z sekcją 5.1 `design.md`: `/home/adam/.nvm/versions/node/v24.24.0/bin/npx`, `args: ["-y", "dbeaver-mcp-server@1.3.0"]`, `env`: `PATH`, `DBEAVER_WORKSPACE`, `DBEAVER_READ_ONLY: "true"`), **nie naruszając i nie wypisując** istniejących wpisów ani tokenów. Zweryfikować poprawność składni JSON (np. `node -e "JSON.parse(require('fs').readFileSync(..., 'utf8')); console.log('OK')"` bez drukowania zawartości). **Plik:** `/home/adam/.gemini/config/mcp_config.json`. *(REQ-MCP-01, REQ-MCP-02, REQ-MCP-03)*
- [x] **T-2.4** (`użytkownik`) Dodać ręcznie połączenie PostgreSQL `alert_cenowy` (`127.0.0.1:5432`, baza `alert_cenowy`, użytkownik/hasło z lokalnego `.env`, opcjonalnie *Read-only connection*) w GUI **DBeaver Community (Flatpak)** zgodnie z `docs/dbeaver-mcp.md` oraz przeładować/zrestartować listę serwerów MCP w Antigravity. *(REQ-MCP-04)*
- [x] **T-2.5** (`koordynator` / `qa-engineer`) Zweryfikować działanie serwera MCP `dbeaver` po zakończeniu `T-2.4`:
  - listowanie połączeń (widoczne `alert_cenowy` obok przykładowego SQLite, brak błędu portu `8976`),
  - listowanie tabel schematu `public` (`users`, `watchers`, `refresh_tokens`, `_prisma_migrations`),
  - bezpieczny odczyt `SELECT COUNT(*) FROM "users"`, `SELECT COUNT(*) FROM "watchers"`, `SELECT COUNT(*) FROM "refresh_tokens"` (bez wypisywania `password_hash`, `token_hash` ani realnych e-maili),
  - próba operacji modyfikującej (`INSERT` / `UPDATE` / `DELETE` / `DROP`) musi zostać odrzucona z powodu `DBEAVER_READ_ONLY=true`, bez zmiany danych ani schematu.
  *(REQ-MCP-01, REQ-MCP-03, REQ-MCP-04, REQ-MCP-05)*

---

## 3. Testy automatyczne E2E (`automation-tester`)

- [x] **T-3.1** (`automation-tester`) Zaktualizować `playwright.config.ts`, dodając `SWAGGER_ENABLED: process.env.SWAGGER_ENABLED ?? 'true'` do `webServer.env`, aby serwer Playwright E2E zawsze wystawiał `/api/docs` niezależnie od globalnego `NODE_ENV`. **Plik:** `playwright.config.ts`. *(REQ-DOCS-01, REQ-DOCS-02)*
- [x] **T-3.2** (`automation-tester`) Utworzyć testy API E2E `apps/api/test/swagger.e2e-spec.ts` (Jest + Supertest z `AppModule`, `configureApp(app)` oraz `setupSwagger(app)`, bezpieczne przywracanie `process.env` w `afterEach`/`afterAll`), pokrywające:
  - `GET /api/docs` → `200 OK` (`text/html`) oraz `GET /api/docs-json` → `200 OK` (`application/json`),
  - poprawny OpenAPI 3.x (`openapi` zaczyna się od `'3.'`, `info.title`, `info.version`), wszystkie `7` ścieżek (`/api/health`, `/api/health/ready`, `/api/auth/register`, `/api/auth/login`, `/api/auth/refresh`, `/api/auth/logout`, `/api/auth/me`) oraz **brak** duplikatu `/api/api/`,
  - kontrakty `health` (tag `health`, brak `security`, `200` dla `health`, `200` i `503` dla `health/ready`),
  - kontrakty `auth` (tag `auth`, `register`: `201`/`400`/`409` + `requestBody` + `Set-Cookie`, `login`: `200`/`400`/`401` + `requestBody` + `Set-Cookie`, `refresh`: `200`/`401` + **brak `requestBody`** + `Set-Cookie` + schemat `refresh_token`, `logout`: `204` + **brak `requestBody`** + `Set-Cookie` + schemat `refresh_token`, `me`: `200`/`401` + `security` z `bearer`),
  - schematy `AuthResponseDto` i `AuthUserDto` **nie** zawierają pól `passwordHash`, `password` ani `refreshToken`,
  - brak wycieku wartości `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` i `DATABASE_URL` w całym serializowanym `/api/docs-json`,
  - zachowanie flag: `NODE_ENV=production` bez `SWAGGER_ENABLED` → `404` (`/api/health` nadal `200`); `NODE_ENV=development` + `SWAGGER_ENABLED=false` → `404`; `NODE_ENV=production` + `SWAGGER_ENABLED=true` → `200`.
  **Plik:** `apps/api/test/swagger.e2e-spec.ts`. *(REQ-DOCS-01..REQ-DOCS-08)*
- [x] **T-3.3** (`automation-tester`) Utworzyć test Playwright E2E `e2e/swagger.spec.ts` (Chromium, same-origin `/api/docs`), realizujący:
  - smoke UI: `GET /api/docs` → `200`, widoczne tagi `health` i `auth` oraz przycisk `Authorize`, brak krytycznych błędów `console.error` / `pageerror`,
  - pełny przepływ: `POST /api/auth/register` (`swagger-e2e-${randomUUID()}@example.com`) → `201`, weryfikacja `context.cookies()` (`refresh_token` ma `httpOnly: true`, `sameSite: 'Strict'`, `path: '/api/auth'`) oraz brak `refresh_token` w `document.cookie`,
  - wklejenie `accessToken` w modal `Authorize` (`bearer`) → `GET /api/auth/me` zwraca `200` z danymi testowego użytkownika,
  - `page.reload()` → autoryzacja `Bearer` pozostaje aktywna (`persistAuthorization: true`) i ponowne `GET /api/auth/me` zwraca `200`,
  - `POST /api/auth/refresh` (bez JSON body) → `200` i rotacja wartości ciasteczka `refresh_token`,
  - `POST /api/auth/logout` → `204` i usunięcie ciasteczka `refresh_token`,
  - ponowne `POST /api/auth/refresh` → `401`,
  - blok **`finally`**: usunięcie testowego użytkownika z PostgreSQL (kaskadowo usuwa też `refresh_tokens`).
  **Plik:** `e2e/swagger.spec.ts`. *(REQ-DOCS-01, REQ-DOCS-04, REQ-DOCS-05, REQ-DOCS-06)*
- [x] **T-3.4** (`automation-tester`) Uruchomić testy E2E: `npm run build:api && npm run test:e2e && npm run test:e2e:pw`. **Oczekiwany wynik:** wszystkie testy API E2E i Playwright E2E przechodzą na zielono, bez pozostawionych danych testowych w bazie. *(REQ-DOCS-01..REQ-DOCS-08)*

---

## 4. QA w przeglądarce (`qa-engineer`)

- [x] **T-4.1** (`qa-engineer`) Wykonać eksploracyjną weryfikację Swagger UI na `localhost` w przeglądarce Chromium:
  - załadowanie `/api/docs` (czytelność tytułu, opisu po polsku, tagów `health` i `auth`, notatki o `HttpOnly` / `SameSite=Strict` / `AUTH_COOKIE_SECURE=false`),
  - okno `Authorize` (schematy `bearer` oraz informacyjny `refresh_token`),
  - wywołanie `GET /api/health` (`200`), `POST /api/auth/login` lub `register` → `GET /api/auth/me` (`200`) po `Authorize`, `page.reload()` z zachowaną autoryzacją `Bearer`, `POST /api/auth/refresh` (`200`) → `POST /api/auth/logout` (`204`) → `POST /api/auth/refresh` (`401`), oraz `GET /api/auth/me` bez tokena (`401`),
  - sprawdzenie braku błędów konsoli oraz braku `refresh_token` w `document.cookie`,
  - usunięcie konta testowego po weryfikacji i zapisanie screenshotów (oraz ewentualnego zrzutu/podsumowania weryfikacji MCP, jeśli `T-2.5` jest gotowe) do `openspec/changes/add-swagger-and-dbeaver-mcp/test-evidence/`.
  *(REQ-DOCS-01, REQ-DOCS-03..REQ-DOCS-06, REQ-MCP-05)*
- [x] **T-4.2** (`qa-engineer`) Sporządzić raport `openspec/changes/add-swagger-and-dbeaver-mcp/qa-report.md` (wynik weryfikacji każdego wymagania `REQ-DOCS-*` i `REQ-MCP-*`, odnośniki do `test-evidence/`, brak wycieku haseł/tokenów/`password_hash` w treści raportu oraz lista ewentualnych defektów). *(REQ-DOCS-01..REQ-DOCS-08, REQ-MCP-01..REQ-MCP-07)*

---

## 5. Code Review (max 3 cykle), Guardrails i domknięcie etapu

- [x] **T-5.1** (`code-reviewer`) Przeprowadzić read-only przegląd zmian względem `proposal.md`, delta `specs/`, `design.md`, zasad bezpieczeństwa i czystości `packages/shared/` oraz `add-jwt-auth`; przekazać uwagi (ew. pytania `[QUESTION -> business-analyst]` / `[QUESTION -> architect]`) i werdykt `APPROVED` / `CHANGES_REQUESTED` do `openspec/changes/add-swagger-and-dbeaver-mcp/review.md`. W razie `CHANGES_REQUESTED`: cykl naprawczy przez `senior-developer` → implementator → ponowne testy (max 3 cykle). *(REQ-DOCS-01..REQ-DOCS-08, REQ-MCP-01..REQ-MCP-07)*
- [x] **T-5.2** (`koordynator`) Uruchomić pełną bramkę jakości `npm run guardrails` (`lint` + `format:check` + `audit` + `build` + `test:unit` + `test:e2e`) przy **zamkniętym** DBeaverze Community. **Oczekiwany wynik:** 100% zielone, brak zależności od DBeavera/MCP. *(REQ-DOCS-08, REQ-MCP-07)*
- [x] **T-5.3** (`koordynator` + `użytkownik`) Po uzyskaniu werdyktu `APPROVED`, zielonego `npm run guardrails` i wyraźnej akceptacji użytkownika: odhaczyć **Etap 4.5** w `ROADMAP.md` (`- [x]`). **Nie wykonywać `git commit` ani `git push` bez wyraźnej zgody użytkownika.** *(domknięcie etapu)*

---

## Zależności i równoległość

- **Ścieżka krytyczna Swagger:** `T-1.1` → (`T-1.2`, `T-1.3`, `T-1.4`) → (`T-1.5`, `T-1.6`) → `T-1.7` → `T-1.8` → `T-1.10` → (`T-3.1`, `T-3.2`, `T-3.3`) → `T-3.4` → (`T-4.1`, `T-4.2`) → `T-5.1` → `T-5.2` → `T-5.3`.
- **Równolegle od początku (niezależne od kodu Swaggera):**
  - `T-1.9` (`.env.example`),
  - `T-2.1` (`docs/dbeaver-mcp.md`),
  - `T-2.2` → `T-2.3` (backup i edycja `mcp_config.json` — po akceptacji planu w bramce Fazy 2).
- **Wspólna zależność MCP:** `T-2.4` (krok użytkownika w GUI DBeavera) może ruszyć równolegle z `T-1.x`, ale jest warunkiem koniecznym dla `T-2.5` (weryfikacja odczytu tabel i blokady zapisu).
- **Nie blokuje `guardrails`:** `T-2.4` i `T-2.5` **nie** blokują uruchomienia `T-3.x` ani `T-5.2` (`npm run guardrails`).

---

## Ryzyka / bramki

1. **Bramka audytu zależności (`T-1.1`):** po instalacji `@nestjs/swagger@^11.4.8` i `swagger-ui-express` musi przejść `npm run audit` (`high` / `--omit=dev moderate`). Ewentualne podatności przejściowe wymagają `overrides` (bez obniżania progów audytu) lub eskalacji do Koordynatora.
2. **Bramka braku duplikatu `/api/api/` (`T-1.7`, `T-3.2`):** `setupSwagger(app)` musi być wywołane po `configureApp(app)` z `useGlobalPrefix: true` i **bez** `.addServer('/api')`; weryfikuje to automatycznie `swagger.e2e-spec.ts`.
3. **Bramka `requestInterceptor` / ESLint (`T-1.7`, `T-1.10`):** funkcja jest serializowana przez `.toString()` do przeglądarki — brak domknięć i zewnętrznych importów, pełne typowanie bez `any`.
4. **Bramka bezpieczeństwa `mcp_config.json` (`T-2.2`, `T-2.3`):** zakaz edycji bez wcześniejszego backupu `mcp_config.json.bak-YYYY-MM-DD`; zakaz wypisywania i naruszania istniejących tokenów.
5. **Bramka DBeaver `26.3.0` (`T-2.4`, `T-2.5`):** do czasu dodania połączenia `alert_cenowy` przez użytkownika `T-2.5` pozostaje w stanie oczekiwania (nie blokuje `npm run guardrails` ani testów Swaggera). Jeśli `dbeaver-mcp-server@1.3.0` nie odszyfruje hasła z `credentials-config.json` DBeavera `26.3.0`, zgłosić Koordynatorowi przełączenie na plan awaryjny `@bytebase/dbhub` (`v2.9.0`, tryb read-only).
6. **Brak regresji `add-jwt-auth` i `packages/shared/` (`T-5.1`):** reviewer potwierdza brak zmian w `configure-app.ts`, `auth.config.ts`, `app.module.ts`, logice `auth`/`health` oraz `packages/shared/`.

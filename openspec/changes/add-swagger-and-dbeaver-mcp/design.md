# Design: Dokumentacja Swagger (OpenAPI) i podpięcie MCP do DBeavera (`add-swagger-and-dbeaver-mcp`)

Dokument architektury dla **Etapu 4.5** projektu **Alert Cenowy (OLX & Vinted)**. Stanowi techniczne rozwinięcie [proposal.md](./proposal.md) oraz specyfikacji delta [specs/api-docs/spec.md](./specs/api-docs/spec.md) i [specs/database-mcp/spec.md](./specs/database-mcp/spec.md).

Projekt pozostaje celowo prosty, modularny i edukacyjny: dodaje dokumentację OpenAPI/Swagger UI do istniejącego API bez ingerencji w logikę biznesową niezarchiwizowanej zmiany `add-jwt-auth`, utrzymuje czystość pakietu `@alert-cenowy/shared` oraz definiuje bezpieczną, *read-only* integrację MCP z lokalnym PostgreSQL zarządzanym w DBeaver Community (`Flatpak`).

---

## 1. Kontekst repozytorium i zweryfikowane założenia

Z analizy aktualnego kodu i konfiguracji wynikają następujące fakty:

- **Monorepo:** `apps/api` (`@alert-cenowy/api`, NestJS `^11.0.0`, Express z `@types/express` `^5.0.0`, TypeScript `^5.7.3`, `strict: true`) oraz `packages/shared` (`@alert-cenowy/shared`, zero zależności frameworkowych).
- **Istniejące endpointy (`7`):**
  - `HealthController` (`apps/api/src/modules/health/health.controller.ts`): `GET /api/health`, `GET /api/health/ready`.
  - `AuthController` (`apps/api/src/modules/auth/auth.controller.ts`): `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/refresh`, `POST /api/auth/logout`, `GET /api/auth/me`.
- **Bootstrap i mock w testach:**
  - `apps/api/src/main.ts` wywołuje `configureApp(app)` i uruchamia serwer na `PORT` (domyślnie `3000`).
  - `apps/api/src/configure-app.ts` ustawia `app.setGlobalPrefix('api')`, `cookieParser()`, `enableCors({ origin: authConfig.corsOrigins, credentials: true })` oraz globalny `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })`.
  - `apps/api/src/configure-app.spec.ts` używa lekkiego mocka `INestApplication` posiadającego wyłącznie `get`, `setGlobalPrefix`, `use`, `enableCors` i `useGlobalPipes` — **nie** implementuje adaptera Express ani kontenera modułów potrzebnego dla `SwaggerModule`.
- **Kontrakty współdzielone (`packages/shared/src/`):** `HealthResponse`, `ReadinessResponse`, `AuthUser`, `AuthResponse`, `RegisterRequest`, `LoginRequest` oraz stałe `AUTH_EMAIL_MAX_LENGTH = 254`, `AUTH_PASSWORD_MIN_LENGTH = 8`, `AUTH_PASSWORD_MAX_LENGTH = 128`, `AUTH_REFRESH_TOKEN_MAX_LENGTH = 2048`.
- **Ciasteczko `refresh_token` (`apps/api/src/modules/auth/utils/refresh-token-cookie.ts`):** stałe `REFRESH_TOKEN_COOKIE_NAME = 'refresh_token'`, `REFRESH_TOKEN_COOKIE_PATH = '/api/auth'`, atrybuty `httpOnly: true`, **`sameSite: 'strict'`**, `secure` sterowane przez `AUTH_COOKIE_SECURE` (w `clearRefreshTokenCookie` celowo bez `maxAge` ze względu na Express v5).
- **Konfiguracja i walidacja env:** `AppModule` rejestruje `ConfigModule.forRoot({ isGlobal: true, envFilePath: ['.env', '../../.env'], validate: validateAuthEnv })`. Konwencja `auth.config.ts` to *fail-fast* przy błędnych wartościach zmiennych boolean (`'true'`/`'false'`).
- **Playwright (`playwright.config.ts`):** uruchamia `PORT=3100 node apps/api/dist/main.js` z `baseURL` `http://127.0.0.1:3100` (lub `PLAYWRIGHT_BASE_URL`), przekazując testowe `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `AUTH_COOKIE_SECURE='false'` i `CORS_ORIGIN`.
- **Baza danych (`apps/api/prisma/schema.prisma`):**
  - Modele Prisma: `User`, `RefreshToken`, `Watcher` (enum `MarketplacePlatform`).
  - Fizyczne nazwy tabel w schemacie `public` PostgreSQL (`@@map`): **`users`**, **`refresh_tokens`**, **`watchers`** (plus techniczna tabela `_prisma_migrations` i enum `marketplace_platform`). Ma to bezpośrednie znaczenie w surowych zapytaniach SQL przez MCP!
- **DBeaver i środowisko hosta:**
  - Zainstalowany **DBeaver Community `26.3.0`** (Flatpak `io.dbeaver.DBeaverCommunity`), workspace: `/home/adam/.var/app/io.dbeaver.DBeaverCommunity/data/DBeaverData/workspace6`.
  - W `workspace6/General/.dbeaver/data-sources.json` istnieje obecnie tylko przykładowe połączenie SQLite (`DBeaver Sample Database (SQLite)`).
  - Node `v24.24.0` i `npm`/`npx` zainstalowane przez NVM pod `/home/adam/.nvm/versions/node/v24.24.0/bin`.
  - Globalna konfiguracja MCP Antigravity: `/home/adam/.gemini/config/mcp_config.json`.
- **Jakość i ESLint:** `eslint.config.mjs` wymusza `recommendedTypeChecked` na `apps/api/src/**/*.ts` i `packages/shared/src/**/*.ts`, oraz `recommended` na `apps/api/test/**/*.ts`, `e2e/**/*.ts` i `playwright.config.ts`. Główna bramka: `npm run guardrails` (`lint` + `format:check` + `audit` + `build` + `test:unit` + `test:e2e`).

### Nowe zależności (wyłącznie w `apps/api/package.json`)

- **`dependencies`:**
  - `@nestjs/swagger`: `^11.4.8` (linia v11, kompatybilna z `@nestjs/core: ^11.0.0` — **nie** instalować v12!),
  - `swagger-ui-express` (zgodny z `peerDependencies` paczki `@nestjs/swagger@^11.4.8` i adapterem Express w `@nestjs/platform-express`).
- **`packages/shared/package.json`:** **brak** nowych zależności (zero `@nestjs/swagger`, zero pakietów NestJS).
- **MCP dla DBeavera:** **brak** zależności w `package.json` monorepo — serwer MCP działa poza procesem aplikacji (uruchamiany z `mcp_config.json` przez `npx`).
- **Uwaga dot. `npm run audit`:** `npm run guardrails` uruchamia `npm audit --audit-level=high && npm audit --omit=dev --audit-level=moderate`. Po instalacji zależności należy zweryfikować wynik audytu bez obniżania progów (w razie potrzeby rozwiązać podatności przejściowe przez `overrides` w root `package.json`).

---

## 2. Główne decyzje architektoniczne (ADR)

### ADR-01: Linia `@nestjs/swagger@^11.4.8` + jawne dekoratory `@ApiProperty` (bez pluginu CLI)

- **Decyzja:** Instalujemy wyłącznie `@nestjs/swagger@^11.4.8` i `swagger-ui-express` w `apps/api/package.json`. Schematy DTO opisujemy jawnymi dekoratorami `@ApiProperty` oraz dekoratorami `@Api*` na kontrolerach — bez włączania pluginu kompilatora Swagger w `nest-cli.json`.
- **Alternatywy:**
  - `@nestjs/swagger@12` — **odrzucone**: wymaga NestJS 12 (niekompatybilne z `@nestjs/core@^11.0.0`).
  - Plugin CLI `@nestjs/swagger` w `nest-cli.json` — wymaga dodatkowej konfiguracji dla `ts-jest` / `nest build`, bywa mniej przewidywalny przy interfejsach ze współdzielonego pakietu i ukrywa kontrakty OpenAPI przed osobą uczącą się kodu.
  - Przeniesienie DTO z `@ApiProperty` do `packages/shared/` — **odrzucone**: złamałoby czystość pakietu współdzielonego (`REQ-DOCS-07`) i obciążyłoby przyszły frontend `apps/web/` zależnościami backendowymi.
- **Uzasadnienie:** Jawne dekoratory przy zaledwie 7 endpointach są czytelne, edukacyjne, działają identycznie w `nest build`, `ts-jest` i `node dist/main.js`, a jednocześnie w 100% respektują granicę między `@alert-cenowy/api` i `@alert-cenowy/shared`.

### ADR-02: Wydzielenie `swagger.config.ts` i `swagger.ts` poza `configureApp(app)` + *fail-fast* dla `SWAGGER_ENABLED`

- **Decyzja:** Konfigurację OpenAPI wydzielamy do dwóch lekkich plików w katalogu bootstrapu `apps/api/src/`:
  - `swagger.config.ts` — stałe i parsowanie flagi `SWAGGER_ENABLED` (oraz pomocnicza `isSwaggerEnabled`),
  - `swagger.ts` — `createOpenApiDocument(app)` oraz `setupSwagger(app): boolean`.
  Funkcję `setupSwagger(app)` wywołujemy osobno w `apps/api/src/main.ts` (bezpośrednio **po** `configureApp(app)`) oraz w `apps/api/test/swagger.e2e-spec.ts`. Dla nieprawidłowej wartości `SWAGGER_ENABLED` (innej niż `'true'`/`'false'`) stosujemy strategię ***fail-fast*** (wyjątek konfiguracyjny `Error`), spójną z `AUTH_COOKIE_SECURE` w `auth.config.ts`.
- **Alternatywy:**
  - Wywołanie `setupSwagger(app)` wewnątrz `configureApp(app)` — zepsułoby istniejący `configure-app.spec.ts` (lekki mock `INestApplication`), wymusiłoby jego komplikowanie albo ukryte pomijanie Swaggera w testach oraz spowolniłoby wszystkie testy E2E niekorzystające z OpenAPI.
  - Modyfikacja `validateAuthEnv` w `apps/api/src/modules/auth/auth.config.ts` — naruszałaby zasadę niewtrącania się w niezarchiwizowaną zmianę `add-jwt-auth`.
  - Strategia *fail-safe* (ignorowanie błędnej wartości `SWAGGER_ENABLED` i ciche wyłączenie przy `NODE_ENV=production`) — bezpieczna produkcyjnie, ale może ukryć literówkę (np. `SWAGGER_ENABLED=yes`) na środowisku testowym/dev; *fail-fast* natychmiast sygnalizuje błąd konfiguracyjny i również nigdy nie włącza Swaggera przypadkowo na produkcji.
- **Uzasadnienie:** Zero zmian w `configure-app.ts`, `configure-app.spec.ts`, `app.module.ts` i `auth.config.ts` (brak konfliktów z `add-jwt-auth`). Globalny `ConfigModule` jest już dostępny w kontenerze DI (`app.get(ConfigService)`), więc `setupSwagger(app)` czyta wartości z `.env` i `process.env` bez dodatkowej integracji w `AppModule`.

### ADR-03: Prefiks `/api` w `SwaggerModule.setup` bez `.addServer('/api')`

- **Decyzja:** `setupSwagger(app)` musi być wywoływane **po** `configureApp(app)` (czyli po `app.setGlobalPrefix('api')`). Używamy:
  ```ts
  SwaggerModule.setup(SWAGGER_DOCS_PATH, app, document, {
    useGlobalPrefix: true,
    jsonDocumentUrl: SWAGGER_JSON_PATH, // 'docs-json'
    ...
  });
  ```
  i celowo **nie** wywołujemy `.addServer('/api')` w `DocumentBuilder`.
- **Alternatywy:**
  - Ręczne ustawienie ścieżki `'api/docs'` bez `useGlobalPrefix: true` — mniej odporne na zmianę prefiksu globalnego i niespójne z domyślną ścieżką `jsonDocumentUrl`.
  - Dodanie `.addServer('/api')` — **błąd**: ponieważ `app.setGlobalPrefix('api')` jest ustawione przed `createDocument()`, NestJS sam poprzedza wszystkie ścieżki w `paths` prefiksem `/api/...`; dodanie serwera `/api` wygenerowałoby zduplikowane żądania `/api/api/health`!
- **Uzasadnienie:** Zapewnia spójne ścieżki `/api/docs` (UI), `/api/docs-json` (OpenAPI JSON) oraz poprawne wywołania „Try it out” na `/api/health`, `/api/auth/...` (`REQ-DOCS-01`). Poprawność ścieżek i brak `/api/api/` weryfikujemy automatycznie w `apps/api/test/swagger.e2e-spec.ts`.

### ADR-04: Autoryzacja w Swagger UI — `Bearer` JWT + dokumentacyjny schemat cookie `HttpOnly`

- **Decyzja:** Rejestrujemy dwa schematy bezpieczeństwa w `DocumentBuilder`:
  1. `addBearerAuth(..., 'bearer')` (`type: 'http'`, `scheme: 'bearer'`, `bearerFormat: 'JWT'`, `in: 'header'`) — przypisany **wyłącznie** do chronionego `GET /api/auth/me`.
  2. `addCookieAuth(REFRESH_TOKEN_COOKIE_NAME, { type: 'apiKey', in: 'cookie', ... }, 'refresh_token')` — przypisany do `POST /api/auth/refresh` i `POST /api/auth/logout` w celach dokumentacyjnych.
  W `swaggerOptions` ustawiamy:
  - `persistAuthorization: true` (zapamiętanie tokena `Bearer` między odświeżeniami strony),
  - `withCredentials: true` (dołączanie ciasteczek dla żądań same-origin z „Try it out”),
  - bezdomknięciowy `requestInterceptor` wymuszający `credentials: 'include'` (na wypadek różnic w implementacji `fetch` w bundlu Swagger UI).
- **Alternatywy:**
  - Pominięcie `addCookieAuth` — specyfikacja OpenAPI JSON byłaby mniej samoopisowa dla narzędzi zewnętrznych analizujących `refresh`/`logout`.
  - Osłabienie ciasteczka (usunięcie `HttpOnly` lub dodanie `refreshToken` w JSON body) dla wygody Swaggera — **bezwzględnie odrzucone** (regresja bezpieczeństwa, sprzeczne z `add-jwt-auth` i `REQ-DOCS-06`).
- **Uzasadnienie i znany niuans UX:** Schemat `addCookieAuth` powoduje pojawienie się pola `refresh_token` w oknie `Authorize` Swagger UI, ale przeglądarka **nie pozwala** JavaScriptowi ustawić ani nadpisać ciasteczka `HttpOnly`. Dlatego w `.setDescription(...)`, opisie schematu `refresh_token` oraz opisach endpointów `refresh`/`logout` zamieszczamy wyraźną notatkę po polsku, że ciasteczko jest zarządzane automatycznie przez przeglądarkę po `register`/`login` i lokalnie po HTTP wymaga `AUTH_COOKIE_SECURE=false`.

### ADR-05: Wybór serwera MCP dla DBeaver Community `26.3.0` (Flatpak) — `dbeaver-mcp-server` *read-only*

- **Decyzja (rekomendowana do zatwierdzenia w `proposal.md`):** Używamy zewnętrznego serwera MCP `dbeaver-mcp-server` (transport `stdio`, przypięcie wersji `dbeaver-mcp-server@1.3.0` rekomendowane dla powtarzalności i bezpieczeństwa łańcucha dostaw), uruchamianego z pełnej ścieżki do `npx` w NVM (`/home/adam/.nvm/versions/node/v24.24.0/bin/npx`), z `DBEAVER_WORKSPACE` wskazującym na katalog Flatpak i wymuszonym `DBEAVER_READ_ONLY=true`.
- **Porównanie alternatyw:**

| Kryterium | `dbeaver-mcp-server` (`v1.3.0`) *(rekomendacja)* | `@bytebase/dbhub` (`v2.9.0`) | `@modelcontextprotocol/server-postgres` (`v0.6.2`) |
| --- | --- | --- | --- |
| Kompatybilność z DBeaver Community `26.3.0` (Flatpak) | **Tak** — czyta `workspace6` bez portu PRO `8976` | Niezależny od DBeavera (bezpośredni DSN PostgreSQL) | Niezależny od DBeavera (bezpośredni DSN PostgreSQL) |
| Konfiguracja poświadczeń | Połączenie zarządzane w GUI DBeavera (brak hasła w `mcp_config.json`) | DSN / hasło w `mcp_config.json` lub zmiennych środowiskowych | `DATABASE_URL` w `mcp_config.json` (wymaga sekretu w configu) |
| Tryb *read-only* | Jawna flaga `DBEAVER_READ_ONLY=true` | Obsługuje tryb read-only (flagi/role DB) | Domyślnie read-only (transakcje `READ ONLY`) |
| Utrzymanie i dojrzałość | Dobre, celowane dokładnie w DBeaver Community | Bardzo aktywne, obsługa wielu silników DB | Archiwalny / słabsze utrzymanie referencyjnego serwera |
| Główne ryzyko | Zależy od formatu `data-sources.json` / szyfrowania haseł w DBeaver `26.3.0` | Rozdwojenie konfiguracji (DBeaver osobno, MCP osobno) | Brak aktywnego rozwoju + hasło w `mcp_config.json` |

- **Uzasadnienie:** `dbeaver-mcp-server` najlepiej odpowiada celowi Etapu 4.5 (brak duplikacji połączeń, brak haseł w `mcp_config.json`, pełna zgodność z DBeaver Community Flatpak). Jeśli w Fazie 2 okaże się, że DBeaver `26.3.0` zmienił sposób szyfrowania poświadczeń w `credentials-config.json` i odczyt z `dbeaver-mcp-server` zawiedzie, mamy gotowy plan awaryjny w postaci `@bytebase/dbhub` (w trybie read-only i najlepiej z dedykowaną rolą PostgreSQL `SELECT`-only).

---

## 3. Struktura zmian i granice modułów

Zmiana ściśle respektuje architekturę modularnego monolitu — **nie** wprowadza nowych modułów domenowych ani zależności między `HealthModule` i `AuthModule`.

```text
apps/api/
├── package.json                              # + @nestjs/swagger@^11.4.8, swagger-ui-express
├── src/
│   ├── main.ts                               # configureApp(app) -> setupSwagger(app) (+ log URL gdy włączony)
│   ├── swagger.config.ts                     # NOWY: stałe ścieżek/tytułu, parseSwaggerConfig / isSwaggerEnabled (fail-fast)
│   ├── swagger.config.spec.ts                # NOWY: UT dla SWAGGER_ENABLED x NODE_ENV i niepoprawnych wartości
│   ├── swagger.ts                            # NOWY: createOpenApiDocument(app), setupSwagger(app)
│   ├── swagger.spec.ts                       # NOWY: UT dla setupSwagger (wyłączony Swagger nie dotyka SwaggerModule)
│   ├── common/
│   │   └── dto/
│   │       └── api-error-response.dto.ts     # NOWY: ApiErrorResponseDto (standardowy błąd NestJS: statusCode, message, error)
│   └── modules/
│       ├── health/
│       │   ├── health.controller.ts          # + dekoratory @ApiTags, @ApiOperation, @ApiOkResponse, @ApiResponse(503)
│       │   └── dto/
│       │       └── health-response.dto.ts    # NOWY: HealthResponseDto, ReadinessResponseDto (implements shared)
│       └── auth/
│           ├── auth.controller.ts            # + dekoratory @ApiTags, @ApiOperation, @Api*Response, @ApiBearerAuth, @ApiCookieAuth
│           └── dto/
│               ├── register.dto.ts           # + dekoratory @ApiProperty (bez zmiany walidacji/transformacji)
│               ├── login.dto.ts              # + dekoratory @ApiProperty (bez zmiany walidacji/transformacji)
│               └── auth-response.dto.ts      # NOWY: AuthUserDto, AuthResponseDto (implements shared)
└── test/
    └── swagger.e2e-spec.ts                   # NOWY: API E2E (/api/docs, /api/docs-json, kontrakty, flagi env, higiena sekretów)

e2e/
└── swagger.spec.ts                           # NOWY: Playwright E2E (UI, HttpOnly cookie, Bearer + persistAuthorization, refresh, logout)

playwright.config.ts                          # + SWAGGER_ENABLED: process.env.SWAGGER_ENABLED ?? 'true' w webServer.env
.env.example                                  # + komentarz i przykład SWAGGER_ENABLED
docs/
└── dbeaver-mcp.md                            # NOWY: instrukcja DBeaver Community + MCP read-only (bez sekretów)
```

*(Poza repozytorium, wyłącznie po akceptacji planu w Fazie 2: kopia zapasowa `/home/adam/.gemini/config/mcp_config.json.bak-YYYY-MM-DD` oraz dopisanie wpisu `dbeaver` w `/home/adam/.gemini/config/mcp_config.json`.)*

### Pliki celowo **nietknięte**
- `packages/shared/**` — zero zmian, brak zależności od `@nestjs/swagger`.
- `apps/api/src/configure-app.ts` i `apps/api/src/configure-app.spec.ts` — brak regresji i zmian mocka.
- `apps/api/src/app.module.ts` i `apps/api/src/modules/auth/auth.config.ts` — brak kolizji z niezarchiwizowaną zmianą `add-jwt-auth`.
- `apps/api/src/modules/health/health.service.ts`, `apps/api/src/modules/auth/auth.service.ts`, `utils/refresh-token-cookie.ts`, `guards/`, `decorators/`, `prisma/` — zero zmian logiki biznesowej ani bazy danych.

---

## 4. Kontrakt OpenAPI / Swagger

### 4.1. Logika flagi `SWAGGER_ENABLED` (`apps/api/src/swagger.config.ts`)

| `NODE_ENV` | `SWAGGER_ENABLED` | Wynik | Zachowanie `/api/docs` i `/api/docs-json` |
| --- | --- | --- | --- |
| `development` / `test` / brak | *(brak / pusty)* | `true` | `200 OK` (Swagger aktywny) |
| `production` | *(brak / pusty)* | `false` | `404 Not Found` (Swagger niezarejestrowany) |
| dowolny | `'true'` | `true` | `200 OK` (jawne włączenie) |
| dowolny | `'false'` | `false` | `404 Not Found` (jawne wyłączenie) |
| dowolny | inna wartość (np. `'yes'`, `'123'`) | **`Error`** | *fail-fast*: błąd konfiguracji `SWAGGER_ENABLED must be either "true" or "false"` |

*Wpis w `.env.example` (komentarz opisujący zachowanie domyślne + bezpieczny placeholder dla dev):*
```dotenv
# OpenAPI / Swagger UI (/api/docs and /api/docs-json)
# Defaults to true when NODE_ENV !== 'production', false when NODE_ENV === 'production'
SWAGGER_ENABLED=true
```

### 4.2. Konfiguracja `DocumentBuilder` i `SwaggerModule.setup` (`apps/api/src/swagger.ts`)

- **Stałe:** `SWAGGER_DOCS_PATH = 'docs'`, `SWAGGER_JSON_PATH = 'docs-json'`, `SWAGGER_BEARER_SECURITY_NAME = 'bearer'`, `SWAGGER_COOKIE_SECURITY_NAME = 'refresh_token'`.
- **Metadane `info`:**
  - `title`: `'Alert Cenowy API'`
  - `version`: `'0.1.0'` (spójna z `apps/api/package.json`)
  - `description` (po polsku): krótki opis projektu **Alert Cenowy (OLX & Vinted)** oraz zwięzła instrukcja testowania przepływu `register`/`login` → `Authorize (bearer)` → `GET /api/auth/me` → `POST /api/auth/refresh` → `POST /api/auth/logout`, z wyraźnym zastrzeżeniem dotyczącym ciasteczka `HttpOnly` `refresh_token` (`SameSite=Strict`, `Path=/api/auth`, `AUTH_COOKIE_SECURE=false` lokalnie po HTTP).
- **Tagi:** `health` („Status działania i gotowości API”), `auth` („Rejestracja, logowanie, sesje JWT i ciasteczko HttpOnly”).
- **Schematy bezpieczeństwa:**
  - `bearer`: `{ type: 'http', scheme: 'bearer', bearerFormat: 'JWT', in: 'header', description: 'Wklej sam accessToken JWT (bez prefiksu "Bearer ").' }`
  - `refresh_token`: `{ type: 'apiKey', in: 'cookie', name: REFRESH_TOKEN_COOKIE_NAME, description: 'Ciasteczko HttpOnly (SameSite=Strict, Path=/api/auth, Secure wg AUTH_COOKIE_SECURE). Zarządzane automatycznie przez przeglądarkę — nie można go odczytać ani ręcznie wstrzyknąć przez JavaScript lub okno Authorize.' }`
- **Opcje `SwaggerModule.setup`:**
  - `useGlobalPrefix: true` → rejestruje `/api/docs` oraz `/api/docs-json`,
  - `jsonDocumentUrl: 'docs-json'`,
  - `customSiteTitle: 'Alert Cenowy API — Swagger UI'`,
  - `swaggerOptions`:
    - `persistAuthorization: true`,
    - `withCredentials: true`,
    - `requestInterceptor`: czysta funkcja bez domknięć (uwaga: `swagger-ui-express` serializuje ją przez `.toString()` do JS w przeglądarce — nie wolno w niej używać zewnętrznych zmiennych ani importów!), ustawiająca `req.credentials = 'include'`.

*(Uwaga ESLint: w `swagger.ts` typ parametru `requestInterceptor` definiujemy prostym interfejsem lokalnym, np. `interface SwaggerRequest { credentials?: string }`, bez użycia `any`, aby przejść `recommendedTypeChecked`.)*

### 4.3. Mapowanie endpointów i nagłówka `Set-Cookie`

Wspólny opis nagłówka `Set-Cookie` (budowany na podstawie stałych `REFRESH_TOKEN_COOKIE_NAME` i `REFRESH_TOKEN_COOKIE_PATH` importowanych z `modules/auth/utils/refresh-token-cookie.ts`):
- **Ustawienie / rotacja:** `` `${REFRESH_TOKEN_COOKIE_NAME}=<jwt>; Max-Age=<ttlSeconds>; Path=${REFRESH_TOKEN_COOKIE_PATH}; HttpOnly; SameSite=Strict` `` (plus `; Secure`, gdy `AUTH_COOKIE_SECURE=true`, domyślnie w `production`; TTL domyślnie `7d` wg `JWT_REFRESH_EXPIRES_IN`).
- **Czyszczenie:** `` `${REFRESH_TOKEN_COOKIE_NAME}=; Path=${REFRESH_TOKEN_COOKIE_PATH}; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; SameSite=Strict` `` (plus `; Secure`, gdy `AUTH_COOKIE_SECURE=true`; w kodzie `res.clearCookie` celowo bez `maxAge` dla Express v5).

| Metoda i ścieżka | Tag | Bezpieczeństwo | `requestBody` | Odpowiedzi w OpenAPI | `Set-Cookie` |
| --- | --- | --- | --- | --- | --- |
| `GET /api/health` | `health` | *(publiczny)* | brak | `200` (`HealthResponseDto`) | — |
| `GET /api/health/ready` | `health` | *(publiczny)* | brak | `200` (`ReadinessResponseDto`, `status: 'ok'`, `database: 'up'`), `503` (`ReadinessResponseDto`, `status: 'error'`, `database: 'down'`) | — |
| `POST /api/auth/register` | `auth` | *(publiczny)* | `RegisterDto` | `201` (`AuthResponseDto`), `400` (`ApiErrorResponseDto`), `409` (`ApiErrorResponseDto`) | ustawia `refresh_token` przy `201` |
| `POST /api/auth/login` | `auth` | *(publiczny)* | `LoginDto` | `200` (`AuthResponseDto`), `400` (`ApiErrorResponseDto`), `401` (`ApiErrorResponseDto`, generyczny komunikat) | ustawia `refresh_token` przy `200` |
| `POST /api/auth/refresh` | `auth` | `@ApiCookieAuth('refresh_token')` | **brak** | `200` (`AuthResponseDto`), `401` (`ApiErrorResponseDto` — brak/niepoprawny/wygasły/wylogowany/zrotowany token, *reuse detection*) | rotuje przy `200`, czyści przy `401` |
| `POST /api/auth/logout` | `auth` | `@ApiCookieAuth('refresh_token')` | **brak** | `204` *(puste body, idempotentny)* | zawsze czyści `refresh_token` |
| `GET /api/auth/me` | `auth` | `@ApiBearerAuth('bearer')` | brak | `200` (`AuthUserDto`), `401` (`ApiErrorResponseDto`) | — |

### 4.4. DTO schematów odpowiedzi i żądań

Wszystkie klasy response DTO implementują interfejsy z `@alert-cenowy/shared`, więc TypeScript wymusza spójność kontraktów w czasie kompilacji:

- **`HealthResponseDto implements HealthResponse`:** `status` (`enum: ['ok']`), `service` (`'alert-cenowy-api'`), `timestamp` (`format: 'date-time'`), `uptimeSeconds` (`minimum: 0`, `example: 42`).
- **`ReadinessResponseDto implements ReadinessResponse`:** `status` (`enum: ['ok', 'error']`), `service`, `timestamp` (`format: 'date-time'`), `database` (`enum: ['up', 'down']`).
- **`RegisterDto implements RegisterRequest`:** `email` (`format: 'email'`, `maxLength: AUTH_EMAIL_MAX_LENGTH`, `example: 'user@example.com'`), `password` (`format: 'password'`, `minLength: AUTH_PASSWORD_MIN_LENGTH`, `maxLength: AUTH_PASSWORD_MAX_LENGTH`, `example: 'BezpieczneHaslo123'`).
- **`LoginDto implements LoginRequest`:** `email` (`format: 'email'`, `maxLength: AUTH_EMAIL_MAX_LENGTH`, `example: 'user@example.com'`), `password` (`format: 'password'`, `minLength: 1`, `maxLength: AUTH_PASSWORD_MAX_LENGTH`, `example: 'BezpieczneHaslo123'`).
- **`AuthUserDto implements AuthUser`:** `id` (`format: 'uuid'`), `email` (`format: 'email'`), `createdAt` (`format: 'date-time'`).
- **`AuthResponseDto implements AuthResponse`:** `user` (`type: () => AuthUserDto`), `accessToken` (`type: String`, syntetyczny przykład JWT `'<header>.<payload>.<signature>'` lub nieprawdziwy przykład bez sekretów).
- **`ApiErrorResponseDto`:** `statusCode` (`number`), `message` (`oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }]` — oddaje zarówno błędy biznesowe, jak i tablicę błędów `ValidationPipe`), `error` (`string`, opcjonalne).

**Twarde gwarancje schematów:** w `AuthUserDto` i `AuthResponseDto` nigdy nie ma pól `password`, `passwordHash` ani `refreshToken` (`REQ-DOCS-04`, `REQ-DOCS-08`).

---

## 5. Architektura integracji MCP dla DBeaver Community (`Flatpak`)

```mermaid
flowchart LR
    AG["Antigravity (klient MCP)"] -- "stdio (JSON-RPC)" --> MCP["dbeaver-mcp-server (Node v24.24.0)"]
    MCP -- "odczyt definicji połączeń" --> WS["Flatpak workspace6 (data-sources.json)"]
    MCP -- "TCP 127.0.0.1:5432 (DBEAVER_READ_ONLY=true)" --> PG["Docker: alert-cenowy-postgres (alert_cenowy)"]
    GUI["DBeaver Community 26.3.0 (Flatpak)"] -- "zarządzanie połączeniem i hasłem lokalnie" --> WS
    GUI -- "TCP 127.0.0.1:5432" --> PG
```

### 5.1. Bezpieczna procedura modyfikacji `mcp_config.json` (wyłącznie w Fazie 2!)

1. **Obowiązkowy backup przed jakąkolwiek edycją:**
   ```bash
   cp /home/adam/.gemini/config/mcp_config.json "/home/adam/.gemini/config/mcp_config.json.bak-$(date +%F)"
   ```
2. **Dopisanie wyłącznie nowego klucza `dbeaver` wewnątrz `mcpServers`** (wszystkie istniejące wpisy i ich tokeny pozostają nietknięte; zakaz wypisywania sekretów/tokenów z pliku na ekran, w logach lub w czacie):
   ```json
   {
     "dbeaver": {
       "command": "/home/adam/.nvm/versions/node/v24.24.0/bin/npx",
       "args": ["-y", "dbeaver-mcp-server@1.3.0"],
       "env": {
         "PATH": "/home/adam/.nvm/versions/node/v24.24.0/bin:/usr/local/bin:/usr/bin:/bin",
         "DBEAVER_WORKSPACE": "/home/adam/.var/app/io.dbeaver.DBeaverCommunity/data/DBeaverData/workspace6",
         "DBEAVER_READ_ONLY": "true"
       }
     }
   }
   ```
   *(Uwaga: przypięcie `@1.3.0` zwiększa powtarzalność względem nieprzypiętego `dbeaver-mcp-server`. Jeśli narzędzie wymaga restartu MCP, należy odświeżyć listę serwerów MCP / zrestartować Antigravity po zapisaniu pliku i walidacji składni JSON.)*
3. **Brak sekretów:** w wpisie `dbeaver` nie ma żadnego hasła bazodanowego ani `DATABASE_URL`.

### 5.2. Połączenie PostgreSQL `alert_cenowy` w DBeaver Community

Użytkownik dodaje połączenie ręcznie w GUI DBeavera (hasło pozostaje wyłącznie pod jego kontrolą i nigdy nie trafia do repozytorium ani czatu):
- **Nazwa połączenia:** `alert_cenowy` (obok istniejącego `DBeaver Sample Database (SQLite)` — nie wymaga jego usuwania),
- **Typ / Host / Port:** `PostgreSQL`, `127.0.0.1`, `5432`,
- **Baza danych:** `alert_cenowy`,
- **Użytkownik / Hasło:** zgodnie z lokalnym plikiem `.env` (`POSTGRES_USER` / `POSTGRES_PASSWORD`),
- **Opcjonalne utwardzenie:** w DBeaverze można zaznaczyć *Read-only connection* (dodatkowa warstwa *defense in depth* obok `DBEAVER_READ_ONLY=true`).

### 5.3. Weryfikacja działania MCP i blokady zapisu

Po dodaniu połączenia i przeładowaniu MCP w Antigravity sprawdzamy:
1. **Listowanie połączeń:** widoczne jest `alert_cenowy`.
2. **Listowanie tabel schematu `public`:** zwraca tabele fizyczne odpowiadające modelom Prisma:
   - **`users`** (model `User`),
   - **`watchers`** (model `Watcher`),
   - **`refresh_tokens`** (model `RefreshToken`),
   - `_prisma_migrations` (techniczna tabela migracji).
3. **Bezpieczny odczyt `SELECT`:** np. `SELECT COUNT(*) FROM "users";`, `SELECT COUNT(*) FROM "watchers";`, `SELECT COUNT(*) FROM "refresh_tokens";` (w raportach **nie** wypisujemy wartości `password_hash`, `token_hash` ani realnych adresów e-mail użytkowników).
4. **Test blokady zapisu (*read-only*):** próba wykonania `INSERT`, `UPDATE`, `DELETE` lub `DROP` (np. na nieistniejącej testowej tabeli albo w bezpiecznym kontekście) musi zostać odrzucona przez `dbeaver-mcp-server` przy `DBEAVER_READ_ONLY=true`, bez modyfikacji danych i schematu.

### 5.4. Zawartość instrukcji w repozytorium (`docs/dbeaver-mcp.md`)

- Wyjaśnienie różnicy **DBeaver Community** vs **PRO** (dlaczego brak wbudowanego portu `8976`).
- Instrukcja dodania połączenia PostgreSQL `alert_cenowy` (`127.0.0.1:5432`, bez haseł — odniesienie do lokalnego `.env`).
- Instrukcja kopii zapasowej `mcp_config.json.bak-YYYY-MM-DD` i konfiguracji `dbeaver-mcp-server` (`DBEAVER_WORKSPACE`, `DBEAVER_READ_ONLY=true`, Node `v24.24.0`).
- Procedura weryfikacji tabel (`users`, `watchers`, `refresh_tokens` / modele Prisma `User`, `Watcher`, `RefreshToken`) oraz testu *read-only*.
- Krótka sekcja **Troubleshooting**:
  - `npx: command not found` w GUI Antigravity (brak NVM w `PATH` → pełna ścieżka do `/home/adam/.nvm/versions/node/v24.24.0/bin/npx`),
  - brak połączenia `alert_cenowy` w `workspace6/General/.dbeaver/data-sources.json` (widoczny tylko SQLite),
  - błąd połączenia TCP (sprawdź `docker compose ps` / `npm run db:up` dla `alert-cenowy-postgres`),
  - problemy z uprawnieniami Flatpak / niewłaściwa ścieżka `DBEAVER_WORKSPACE`,
  - nieodświeżona lista narzędzi MCP po edycji `mcp_config.json` (wymagane przeładowanie MCP / restart Antigravity),
  - niepowodzenie odszyfrowania hasła z `credentials-config.json` DBeavera `26.3.0` (fallback: `@bytebase/dbhub` read-only).

---

## 6. Bezpieczeństwo i brak regresji

1. **Ochrona produkcji:** domyślne wyłączenie Swagger UI przy `NODE_ENV=production` ogranicza powierzchnię rekonesansu API.
2. **Brak sekretów w OpenAPI i repozytorium:** przykłady DTO są w 100% syntetyczne; test API E2E skanuje cały serializowany `/api/docs-json` pod kątem braku wartości `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` i `DATABASE_URL`; `docs/dbeaver-mcp.md` używa wyłącznie placeholderów.
3. **Zachowanie ochrony `HttpOnly`:** Swagger UI nie osłabia `HttpOnly`, `SameSite=Strict` ani `Path=/api/auth` ciasteczka `refresh_token`. `document.cookie` nie widzi tokena.
4. **Bezpieczeństwo `mcp_config.json`:** obowiązkowy backup z datą przed edycją, modyfikacja wyłącznie klucza `dbeaver`, brak wypisywania tokenów innych serwerów MCP.
5. **Bezpieczeństwo bazy danych:** `DBEAVER_READ_ONLY=true` blokuje `INSERT`/`UPDATE`/`DELETE`/`DROP`/`ALTER`/`TRUNCATE` ze strony narzędzi AI.
6. **Brak anty-botów / zewnętrznych API:** zmiana nie dotyka OLX ani Vinted.
7. **Zgodność z modularnym monolitem i `add-jwt-auth`:** brak zmian w logice `health` i `auth`, brak zależności cyklicznych, brak modyfikacji `configure-app.ts` i `packages/shared/`.

---

## 7. Strategia testowania

### 7.1. Testy jednostkowe (Jest)
- `apps/api/src/swagger.config.spec.ts`:
  - `NODE_ENV` = `development` / `test` / `undefined` bez `SWAGGER_ENABLED` → `true`,
  - `NODE_ENV=production` bez `SWAGGER_ENABLED` → `false`,
  - jawne `SWAGGER_ENABLED=true` w `production` → `true`,
  - jawne `SWAGGER_ENABLED=false` w `development` → `false`,
  - trimowanie spacji (`' true '`, `' false '`),
  - nieprawidłowe wartości (`'yes'`, `'123'`, `'1'`) → `Error` (*fail-fast*).
- `apps/api/src/swagger.spec.ts`:
  - gdy `SWAGGER_ENABLED=false`, `setupSwagger(app)` zwraca `false` i nie wywołuje `SwaggerModule.createDocument` ani `SwaggerModule.setup` (szpiegowane przez `jest.spyOn`),
  - gdy `SWAGGER_ENABLED` jest nieprawidłowe, `setupSwagger(app)` propaguje błąd konfiguracyjny.
- Istniejące testy jednostkowe (w tym `configure-app.spec.ts`, `health.*.spec.ts`, `auth.*.spec.ts`) pozostają bez zmian i muszą przejść na zielono.

### 7.2. Testy API E2E (Jest + Supertest — `apps/api/test/swagger.e2e-spec.ts`)
- Aplikacja uruchamiana z `AppModule`, `configureApp(app)` oraz `setupSwagger(app)` (testy zmieniające `NODE_ENV`/`SWAGGER_ENABLED` tworzą izolowany moduł i bezpiecznie przywracają `process.env` w `afterEach`/`afterAll`).
- Pokrycie wymagań `REQ-DOCS-01`..`REQ-DOCS-08`:
  1. `GET /api/docs` → `200 OK` (`text/html`), `GET /api/docs-json` → `200 OK` (`application/json`).
  2. Poprawny dokument OpenAPI 3.x (`openapi` zaczyna się od `'3.'`, `info.title`, `info.version`), `paths` zawiera wszystkie `7` ścieżek `/api/health`, `/api/health/ready`, `/api/auth/register`, `/api/auth/login`, `/api/auth/refresh`, `/api/auth/logout`, `/api/auth/me` i **brak** duplikatu `/api/api/`.
  3. Kontrakty `health`: tag `health`, brak `security`, `200` dla `health`, `200` i `503` dla `health/ready`.
  4. Kontrakty `auth`: tag `auth`; `register` (`201`, `400`, `409`, `requestBody`, `Set-Cookie`); `login` (`200`, `400`, `401`, `requestBody`, `Set-Cookie`); `refresh` (`200`, `401`, **brak `requestBody`**, `Set-Cookie`); `logout` (`204`, **brak `requestBody`**, `Set-Cookie`); `me` (`200`, `401`, `security` zawiera `bearer`).
  5. Schematy `AuthResponseDto` i `AuthUserDto` **nie** zawierają pól `passwordHash`, `password`, `refreshToken`.
  6. Pełny JSON z `/api/docs-json` nie zawiera wartości `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` ani `DATABASE_URL`.
  7. `NODE_ENV=production` bez `SWAGGER_ENABLED` → `/api/docs` i `/api/docs-json` zwracają `404`, `/api/health` zwraca `200`.
  8. `NODE_ENV=development` + `SWAGGER_ENABLED=false` → `404` na `/api/docs` i `/api/docs-json`.
  9. `NODE_ENV=production` + `SWAGGER_ENABLED=true` → `200` na `/api/docs-json`.

### 7.3. Testy Playwright E2E (`e2e/swagger.spec.ts` + `playwright.config.ts`)
- **Zmiana w `playwright.config.ts`:** dodać `SWAGGER_ENABLED: process.env.SWAGGER_ENABLED ?? 'true'` do `webServer.env`, aby uruchomienie serwera E2E było niezależne od globalnego `NODE_ENV`.
- **Przypadki testowe w Chromium (same-origin `http://127.0.0.1:3100/api/docs`):**
  1. **Smoke UI:** otwarcie `/api/docs` zwraca `200`, widoczne są tagi `health` i `auth` oraz przycisk `Authorize`, brak krytycznych błędów `console.error` i `pageerror`.
  2. **Pełny przepływ `register` → `Bearer` + `me` → `reload` (`persistAuthorization`) → `refresh` → `logout` → `refresh` (`401`):**
     - rejestracja unikalnego użytkownika (np. `swagger-e2e-${randomUUID()}@example.com`) przez Swagger UI (`Try it out` → `Execute`) zwraca `201`,
     - sprawdzenie `context.cookies()`: istnieje `refresh_token` z `httpOnly: true`, `sameSite: 'Strict'`, `path: '/api/auth'`,
     - sprawdzenie `page.evaluate(() => document.cookie)`: nie zawiera `refresh_token` (`HttpOnly`),
     - wpisanie `accessToken` w modal `Authorize` (`bearer`), wywołanie `GET /api/auth/me` → `200` z mailem testowego użytkownika,
     - `page.reload()` → autoryzacja `Bearer` nadal aktywna (`persistAuthorization: true`), ponowne `GET /api/auth/me` → `200`,
     - `POST /api/auth/refresh` (bez JSON body) → `200`, wartość ciasteczka `refresh_token` została zrotowana (`newValue !== oldValue`),
     - `POST /api/auth/logout` → `204`, ciasteczko `refresh_token` usunięte z `context.cookies()`,
     - ponowne `POST /api/auth/refresh` → `401`,
     - blok **`finally`**: usunięcie testowego użytkownika z PostgreSQL (np. przez `pg` z `DATABASE_URL`; kaskadowo usuwa też `refresh_tokens`), aby testy nie zaśmiecały bazy.

### 7.4. Weryfikacja manualna / QA i bramka jakości
- `qa-engineer` zapisuje zrzuty ekranu (widok `/api/docs`, modal `Authorize`, wynik `GET /api/auth/me` oraz wynik weryfikacji MCP) do `openspec/changes/add-swagger-and-dbeaver-mcp/test-evidence/`.
- Bramka `npm run guardrails` musi przejść na zielono **niezależnie** od tego, czy DBeaver Community jest uruchomiony (`REQ-MCP-07`).

---

## 8. Ryzyka i plan mitygacji

| Ryzyko | Prawdopodobieństwo | Wpływ | Mitygacja |
| --- | --- | --- | --- |
| Podwójny prefiks `/api/api/...` lub `/docs-json` poza `/api` | Średnie | Średni | `configureApp(app)` przed `setupSwagger(app)`, `useGlobalPrefix: true`, brak `.addServer('/api')`, asercje w `swagger.e2e-spec.ts` |
| Niekompatybilność `@nestjs/swagger` z NestJS 11 lub podatność w `npm run audit` | Niskie | Wysoki | Jawne przypięcie linii `@nestjs/swagger@^11.4.8` (nie v12); w razie podatności przejściowej rozwiązanie przez `overrides` bez obniżania progów audytu |
| Błąd serializacji `requestInterceptor` w Swagger UI (domknięcia / `any` w ESLint) | Niskie | Średni | Czysta funkcja strzałkowa bez importów/domknięć i z lokalnym interfejsem TS; weryfikacja w Chromium (`e2e/swagger.spec.ts`) |
| `dbeaver-mcp-server` nie odczytuje zaszyfrowanego hasła z `credentials-config.json` DBeavera `26.3.0` | Średnie | Średni | Szybki test w Fazie 2; plan awaryjny: `@bytebase/dbhub` (`v2.9.0`) w trybie read-only (osobna rola PostgreSQL `SELECT`-only) |
| Przypadkowe nadpisanie istniejących tokenów w `mcp_config.json` | Niskie | Wysoki | Obowiązkowy backup `mcp_config.json.bak-YYYY-MM-DD`, edycja wyłącznie klucza `dbeaver`, zakaz wypisywania sekretów |
| Różnica nazw modeli Prisma (`User`) vs tabel PostgreSQL (`users`) w SQL przez MCP | Średnie | Niski | Jawne udokumentowanie mapowania `@@map` (`users`, `watchers`, `refresh_tokens`) w `design.md` i `docs/dbeaver-mcp.md` |
| Konflikt z niezarchiwizowaną zmianą `add-jwt-auth` | Niskie | Średni | Zero zmian w logice `auth`, `configure-app.ts`, `auth.config.ts` i `app.module.ts` |

---

## 9. Punkty do potwierdzenia przez użytkownika przed Fazą 2

Architektura przyjmuje jako bazowy wariant wszystkie rekomendacje z [proposal.md](./proposal.md) (do zatwierdzenia w bramce akceptacji):

1. Wybór serwera MCP: **`dbeaver-mcp-server` (`@1.3.0`)** (rekomendowany) vs alternatywa bezpośrednia (`@bytebase/dbhub`).
2. Wymuszenie **`DBEAVER_READ_ONLY=true`**.
3. Reguła **`SWAGGER_ENABLED`** (domyślnie `true` poza `production`, `false` w `production`, jawne `true|false` nadpisuje) — plus doprecyzowanie z tego `design.md`: **fail-fast** dla niepoprawnej wartości (spójnie z `auth.config.ts`).
4. Ręczne dodanie połączenia PostgreSQL `alert_cenowy` (`127.0.0.1:5432`) w GUI DBeaver Community (bez przekazywania hasła przez czat/repo).
5. Dokumentacja rzeczywistego atrybutu **`SameSite=Strict`** ciasteczka `refresh_token`.
6. Lokalizacja dokumentacji konfiguracji DBeaver/MCP w **`docs/dbeaver-mcp.md`**.

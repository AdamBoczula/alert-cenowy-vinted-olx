# Design: Autentykacja — logowanie i tokeny JWT (`add-jwt-auth`)

Dokument architektury dla **Etapu 4** projektu **Alert Cenowy (OLX & Vinted)**. Stanowi techniczne rozwinięcie [proposal.md](./proposal.md) oraz specyfikacji delta [specs/auth/spec.md](./specs/auth/spec.md) i [specs/database/spec.md](./specs/database/spec.md).

Projekt uwzględnia wszystkie **zatwierdzone decyzje użytkownika** z `proposal.md` (w tym transport `refreshToken` wyłącznie przez ciasteczko `HttpOnly` `refresh_token` oraz CORS z `credentials: true`) i pozostaje celowo uproszczony, modularny oraz edukacyjny — tworzy czysty fundament pod **Etap 5** (`Watchers` izolowane per użytkownik) oraz przyszły frontend `apps/web/`.

---

## 1. Kontekst repozytorium i założenia

Z analizy aktualnego stanu repozytorium wynikają następujące fakty architektoniczne:

- **Monorepo:** `apps/api` (`@alert-cenowy/api`, NestJS `11`, TypeScript `5.7`, `strict: true`) i `packages/shared` (`@alert-cenowy/shared`). Brak jeszcze `apps/web/`.
- **Istniejące moduły backendu:** `PrismaModule` (`@Global()`, Prisma `7.10.1` + `@prisma/adapter-pg` + `pg`) oraz `HealthModule` (`GET /api/health`, `GET /api/health/ready`).
- **Bootstrap:** `apps/api/src/main.ts` tworzy aplikację NestJS (adapter Express, `@types/express` `^5.0.0`), obecnie ustawia jedynie `app.setGlobalPrefix('api')`. W ramach Etapu 4 wydzielamy wspólny helper `apps/api/src/configure-app.ts` współdzielony między `main.ts` i testami Supertest.
- **Schemat bazy (`apps/api/prisma/schema.prisma`):** modele `User` (`users`) i `Watcher` (`watchers`) oraz enum `MarketplacePlatform`. Klient Prisma generowany jest do `apps/api/src/generated/prisma` (`moduleFormat = "cjs"`), więc importy typów/błędów `Prisma` pochodzą z `generated/prisma/client`, a nie z `@prisma/client`.
- **Konfiguracja i jakość:** `ConfigModule.forRoot({ isGlobal: true, envFilePath: ['.env', '../../.env'] })`, ESLint 9 z regułami **`recommendedTypeChecked`** dla `apps/api/src/**/*.ts` i `packages/shared/src/**/*.ts` (brak niekontrolowanego `any`, kontrola floating promises), Node `v24.24.0` na Linuxie, bramka `npm run guardrails` (`lint` + `format:check` + `audit` + `build` + `test:unit` + `test:e2e`).
- **Playwright:** `playwright.config.ts` uruchamia `apps/api/dist/main.js` na porcie `3100` (testy `e2e/`). Wymaga to świadomego przekazania testowych zmiennych JWT, `AUTH_COOKIE_SECURE` i `CORS_ORIGIN` w konfiguracji testów, aby **fail-fast** w kodzie produkcyjnym nie zepsuł uruchamiania `npm run test:e2e`.

### Nowe zależności w `apps/api/package.json`

- **`dependencies`:**
  - `argon2` — hashowanie haseł (`argon2id`),
  - `@nestjs/jwt` — podpisywanie i weryfikacja tokenów JWT (`HS256`),
  - `class-validator` oraz `class-transformer` — walidacja i transformacja DTO (`register`, `login`),
  - `cookie-parser` — parsowanie nagłówka `Cookie` do `req.cookies` (odczyt `refresh_token`).
- **`devDependencies`:**
  - `@types/cookie-parser` — typy TypeScript dla middleware `cookie-parser`.

*(W `packages/shared/package.json` nie dodajemy żadnych nowych zależności.)*

---

## 2. Główne decyzje architektoniczne (ADR)

### ADR-01: Granice modułów — pojedynczy `AuthModule` bez wydzielonego `UsersModule`

- **Decyzja:** Całą logikę Etapu 4 umieszczamy w jednym module domenowym `apps/api/src/modules/auth/` (`AuthModule`), który korzysta bezpośrednio z globalnego `PrismaService`. Nie tworzymy na razie osobnego `UsersModule`.
- **Alternatywy:**
  - Wydzielenie `UsersModule` już teraz (`AuthModule -> UsersModule` z eksportowanym `UsersService`).
- **Uzasadnienie:** W projekcie nie istnieją jeszcze żadne operacje biznesowe na użytkowniku poza rejestracją, logowaniem i odczytem bieżącego konta w `GET /api/auth/me`. Przedwczesny podział na dwa moduły zwiększyłby liczbę plików i warstw pośrednich bez realnej wartości domenowej oraz podniósłby ryzyko zależności cyklicznych w przyszłości. Gdy pojawią się endpointy profilu/preferencji (np. ustawienia powiadomień w Etapie 9), wydzielimy `UsersModule` i przeniesiemy tam zapytania do tabeli `users` z jednokierunkową zależnością `AuthModule -> UsersModule`.
- **Eksporty `AuthModule`:** `JwtAuthGuard`, `TokenService` (do weryfikacji tokenów JWT bez ujawniania `PasswordService`). W Etapie 5 `WatchersModule` zaimportuje `AuthModule`, aby używać `@UseGuards(JwtAuthGuard)` i `@CurrentUser()`.

### ADR-02: Hashowanie haseł — `argon2` (`argon2id`) z planem awaryjnym `node:crypto` `scrypt`

- **Decyzja:** Domyślną biblioteką hashowania haseł jest **`argon2`** (algorytm **`argon2id`**). Cała interakcja z biblioteką zostaje zamknięta za jednym serwisem `PasswordService` (metody `hash`, `verify`, `verifyDummy`).
- **Alternatywy:**
  - **`bcrypt` / `bcryptjs`:** odrzucone jako wybór domyślny. Obie implementacje mają znany **limit 72 bajtów** na długość hasła — przy polityce `8..128` znaków z `REQ-AUTH-01` dłuższe hasła byłyby cicho obcinane (lub wymagałyby dodatkowego pre-hashowania). Ponadto `bcryptjs` nie jest *memory-hard* i gorzej broni się przed atakami GPU/ASIC.
  - **`node:crypto` `scrypt`:** bardzo dobry wybór bez zależności zewnętrznych i *memory-hard*, jednak wymaga ręcznego zarządzania formatem zapisu (`scrypt$N$r$p$salt$hash`) oraz `timingSafeEqual`. Trzymamy go jako **plan awaryjny**, gdyby prebuild natywny `argon2` sprawił problem na Node `v24.24.0` lub `npm run audit` wykazałby podatność w drzewie zależności `argon2`.
- **Uzasadnienie:** `argon2id` jest rekomendowanym standardem OWASP (odporność na ataki side-channel i GPU/ASIC, indywidualna sól, format PHC przechowujący parametry wraz z hashem, brak limitu 72 bajtów). Nowoczesne wydania `argon2` wykorzystują stabilne ABI N-API z gotowymi binariami dla Linux x64, więc powinny działać bez kompilacji na Node `v24.24.0`.
- **Parametry:** Jawnie wymuszamy `type: argon2.argon2id` (parametry co najmniej na poziomie rekomendacji OWASP, np. `memoryCost: 19456` KiB, `timeCost: 2`, `parallelism: 1` lub bezpieczniejsze domyślne parametry biblioteki `argon2`, bez ich obniżania na produkcji).

### ADR-03: Mechanizm JWT (`@nestjs/jwt`), konfiguracja ciasteczka i CORS — fail-fast

- **Decyzja:** Używamy `@nestjs/jwt` z **dwoma oddzielnymi sekretami** (`JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`), **jawnym algorytmem `HS256`** przy podpisywaniu i weryfikacji oraz **walidacją konfiguracji fail-fast** przy starcie aplikacji (`ConfigModule.forRoot({ validate: validateAuthEnv })` w `auth.config.ts`). Ta sama walidacja obejmuje `AUTH_COOKIE_SECURE` oraz `CORS_ORIGIN`.
- **Zmienne środowiskowe (dokumentowane w `.env.example` wyłącznie nieprodukcyjnymi placeholderami):**
  - `JWT_ACCESS_SECRET` — wymagany, min. `32` znaki (po `trim()`).
  - `JWT_REFRESH_SECRET` — wymagany, min. `32` znaki (po `trim()`), **musi być różny** od `JWT_ACCESS_SECRET`.
  - `JWT_ACCESS_EXPIRES_IN` — opcjonalny, domyślnie `15m` (format sekund lub `ms`, np. `15m`, `1h`, `900s`).
  - `JWT_REFRESH_EXPIRES_IN` — opcjonalny, domyślnie `7d`.
  - `AUTH_COOKIE_SECURE` — opcjonalny (`'true'` lub `'false'`), domyślnie **`NODE_ENV === 'production'`** (gdy ustawiony na inną wartość niż `'true'`/`'false'`, start kończy się błędem konfiguracyjnym). Dzięki temu lokalny dev, Supertest oraz Playwright działają po HTTP, a produkcja wymusza atrybut `Secure`.
  - `CORS_ORIGIN` — opcjonalny, lista jednego lub kilku dozwolonych originów rozdzielonych przecinkami (po `trim()`), domyślnie **`http://localhost:5173`**. Każdy wpis musi być poprawnym originem `http://` lub `https://` bez ścieżki/query i bez końcowego slasha (`new URL(entry).origin === entry`). **Zakaz wildcarda `*`** (zarówno `'*'`, jak i wzorców zawierających `'*'`) — przy `credentials: true` jest to niedozwolone ze względów bezpieczeństwa i specyfikacji CORS.
- **Brak zakodowanych domyślnych sekretów:** Brak którejkolwiek z wymaganych zmiennych JWT, długość `< 32` znaków, identyczność obu sekretów, błędny format TTL, błędna wartość `AUTH_COOKIE_SECURE` lub niedozwolony `CORS_ORIGIN` przerywa start aplikacji (`Error` z jasnym komunikatem, **bez** wypisywania wartości sekretu).
- **Alternatywy:**
  - Jeden wspólny `JWT_SECRET` i rozróżnianie tylko polem `type` — słabsza obrona w głąb (*defense in depth*); wyciek lub błąd w jednym miejscu kompromituje oba typy tokenów.
  - Klucze asymetryczne `RS256` / `EdDSA` — uzasadnione, gdy wiele niezależnych mikroserwisów weryfikuje tokeny bez dzielenia klucza podpisującego. W modularnym monolicie `HS256` z dwoma silnymi sekretami jest prostszy, szybszy i w pełni bezpieczny.
- **Struktura payloadu JWT (bez wrażliwych danych — JWS jest tylko podpisany, nie zaszyfrowany!):**
  - `accessToken`: `{ sub: string (UUID), email: string, type: 'access', jti: string (UUIDv4), iat, exp }`.
  - `refreshToken`: `{ sub: string (UUID), type: 'refresh', jti: string (UUIDv4), iat, exp }`.
- **Rola `jti`:** gwarantuje, że nawet dwa równoległe logowania tego samego użytkownika w tej samej sekundzie wygenerują różne tokeny JWT i różne `tokenHash`, eliminując kolizje `UNIQUE` w tabeli `refresh_tokens`.
- **Spójność `exp` i `expiresAt`:** Przy zapisie `RefreshToken` do bazy data `expiresAt` wyliczana jest bezpośrednio ze znacznika `exp` nowo podpisanego JWT (`new Date(decoded.exp * 1000)`), zamiast osobnego parsowania `JWT_REFRESH_EXPIRES_IN`. Eliminuje to rozjazd między tokenem, rekordem w bazie i `maxAge` ciasteczka.
- **Ważna uwaga dla `npm run test:e2e`:** Testy E2E oraz `playwright.config.ts` uruchamiają `AppModule` bez gwarancji obecności lokalnego `.env`. Tymczasowe **testowe** wartości `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `AUTH_COOKIE_SECURE='false'` i `CORS_ORIGIN` dostarczymy wyłącznie w warstwie testowej (`apps/api/test/setup-env.ts` oraz `env` w `playwright.config.ts`), nigdy w `apps/api/src/`.

### ADR-04: Przechowywanie refresh tokenów — SHA-256 + atomowa rotacja + *reuse detection*

- **Decyzja:** W tabeli `refresh_tokens` (model `RefreshToken`) przechowujemy wyłącznie **hash SHA-256 (hex, 64 znaki)** surowego `refreshToken`. Rotację realizujemy w atomowej transakcji `prisma.$transaction(...)` z warunkiem `revokedAt: null` oraz obsługą *reuse detection*.
- **Dlaczego SHA-256 zamiast Argon2 dla tokenów?**
  - Hasło użytkownika ma niską entropię (wybiera je człowiek), więc musi używać powolnego algorytmu Argon2id z losową solą.
  - Refresh token JWT ma **wysoką entropię** (losowy `jti` UUIDv4 + 256-bitowy podpis HMAC-SHA256) — atak słownikowy lub siłowy jest niewykonalny.
  - SHA-256 jest **deterministyczny**, co pozwala wykonać szybkie zapytanie `WHERE token_hash = $1` z indeksem `UNIQUE` w czasie `O(log n)`. Losowa sól Argon2 uniemożliwiłaby wyszukiwanie tokena po hashu bez skanowania całej tabeli.
- **Alternatywy:**
  - Stateless refresh token (bez tabeli w bazie) — uniemożliwia wylogowanie (`POST /api/auth/logout`), rotację i wykrywanie ponownego użycia skradzionego tokena.
  - Przechowywanie jawnego JWT w bazie — wyciek bazy danych natychmiast pozwala przejąć wszystkie aktywne sesje.
- **Kluczowa pułapka transakcyjna w *reuse detection*:** Gdy w transakcji wykryjemy ponowne użycie zrotowanego tokena (`revokedAt !== null && replacedById !== null`), wykonujemy `updateMany` unieważniający wszystkie pozostałe aktywne tokeny użytkownika (`revokedAt: null`), a następnie **zwracamy wynik z transakcji (`{ status: 'reuse_detected' }`) zamiast rzucać wyjątek wewnątrz callbacku `$transaction`**. Rzucenie wyjątku w środku spowodowałoby `ROLLBACK` i cofnęłoby unieważnienie sesji! Dopiero **po zakończeniu (commit)** transakcji `AuthService` rzuca `UnauthorizedException` (`401`).

### ADR-05: Transport `refreshToken` przez ciasteczko `HttpOnly` + CORS z `credentials: true`

- **Decyzja:** `refreshToken` jest transportowany **wyłącznie** w ciasteczku `HttpOnly` o nazwie `refresh_token` (`REFRESH_TOKEN_COOKIE_NAME = 'refresh_token'`). Nigdy nie występuje w JSON body (ani w żądaniach, ani w odpowiedziach).
- **Atrybuty ciasteczka:**
  - Przy ustawianiu (`res.cookie`):
    ```ts
    {
      httpOnly: true,
      secure: config.cookieSecure,
      sameSite: 'strict',
      path: '/api/auth',
      maxAge: Math.max(0, expiresAt.getTime() - Date.now()),
    }
    ```
  - Przy czyszczeniu (`res.clearCookie`):
    ```ts
    {
      httpOnly: true,
      secure: config.cookieSecure,
      sameSite: 'strict',
      path: '/api/auth',
    }
    ```
    *(Celowo **bez `maxAge`** — Express v5 emituje ostrzeżenie przy przekazywaniu `maxAge` do `res.clearCookie`, bo sam ustawia `expires` w przeszłości. Pozostałe atrybuty `httpOnly`, `secure`, `sameSite`, `path` muszą odpowiadać atrybutom użytym przy `res.cookie`, aby przeglądarka poprawnie usunęła ciasteczko.)*
- **Konfiguracja w `configureApp(app)`:**
  - `app.use(cookieParser())`,
  - `app.enableCors({ origin: authConfig.corsOrigins, credentials: true })`, gdzie `corsOrigins` pochodzi z `ConfigService` (poprzez współdzielony parser z `auth.config.ts`). Przekazanie jawnej tablicy `string[]` sprawia, że middleware CORS porównuje `Origin` dokładnie, zwraca konkretny origin wraz z `Access-Control-Allow-Credentials: true` i **nie dodaje** `Access-Control-Allow-Origin` dla niedozwolonych originów.
- **Bezpieczny odczyt `req.cookies`:** W helperze `extractRefreshTokenCookie(req: Request): string | undefined` traktujemy `req.cookies` jako `unknown` (bez `any`!), sprawdzamy, czy jest nie-nullowym obiektem, i zwracamy wartość spod klucza `'refresh_token'` wyłącznie wtedy, gdy `typeof value === 'string'`. Chroni to przed błędami runtime oraz naruszeniami reguł ESLint `recommendedTypeChecked`.
- **Alternatywy:**
  - Transport `refreshToken` w JSON body (`localStorage` w przyszłym FE) — odrzucone; podatność na kradzież długotrwałego tokena przy udanym ataku XSS.
  - `SameSite=Lax` lub `None` — `Lax` niepotrzebnie poszerza powierzchnię CSRF dla nawigacji top-level, a `None` wymagałoby dodatkowego tokena CSRF i wymuszenia `Secure` nawet lokalnie. `SameSite=Strict` + zawężone `Path=/api/auth` znacząco ograniczają ryzyko CSRF dla architektury z własnym frontendem i API na tym samym *site* (w produkcji najlepiej za wspólnym reverse proxy).
- **Brak `RefreshTokenDto`:** Ponieważ `POST /api/auth/refresh` i `POST /api/auth/logout` nie przyjmują JSON body, usuwamy `RefreshTokenDto` — obie metody używają wyłącznie `@Req()` / `@Res({ passthrough: true })` i nie dekorują parametru `@Body()`. Ewentualne pole `refreshToken` wysłane przez klienta w JSON body jest ignorowane.

### ADR-06: Ochrona endpointów — jawny `JwtAuthGuard` i `@CurrentUser()` (bez globalnego `APP_GUARD`)

- **Decyzja:** Udostępniamy reużywalny `JwtAuthGuard` oraz dekorator parametru `@CurrentUser()` i stosujemy je **jawnie** przez `@UseGuards(JwtAuthGuard)` na chronionych endpointach (`GET /api/auth/me`, w Etapie 5 `WatchersController`).
- **Alternatywy:**
  - Globalny `APP_GUARD` + własny dekorator `@Public()` na `/api/health`, `/api/health/ready`, `/api/auth/register`, `/api/auth/login`, `/api/auth/refresh`, `/api/auth/logout`.
- **Uzasadnienie:** W Etapie 4 mamy tylko **1** chroniony endpoint wobec 6 publicznych. Jawny `@UseGuards(JwtAuthGuard)` gwarantuje zerowe ryzyko regresji na `/api/health` i `/api/health/ready` (`REQ-AUTH-09`), nie wymaga modyfikacji `HealthModule` i jest znacznie bardziej przejrzysty edukacyjnie (widać bezpośrednio na kontrolerze, który endpoint wymaga tokena). Gdy w przyszłości liczba chronionych modułów wzrośnie, migracja do `APP_GUARD` + `@Public()` będzie trywialna.
- **Typowanie bez `any` (zgodne z `recommendedTypeChecked`):** Definiujemy interfejs `AuthenticatedRequest extends Request { user?: AuthUser }`, który służy zarówno `JwtAuthGuard`, jak i `@CurrentUser()`. Jeśli `@CurrentUser()` zostanie przypadkiem użyty bez `JwtAuthGuard` (brak `request.user`), rzuca `UnauthorizedException` zamiast zwracać `undefined`.
- **Weryfikacja istnienia użytkownika:** `JwtAuthGuard` nie ufa ślepo payloadowi JWT — każdorazowo sprawdza w bazie `prisma.user.findUnique({ where: { id: payload.sub }, select: { id: true, email: true, createdAt: true } })` (po uprzednim sprawdzeniu formatu UUID, żeby zły `sub` nie wywołał `P2023` / `500`). Usunięcie użytkownika natychmiast odcina mu dostęp nawet z ważnym `accessToken`.

### ADR-07: Walidacja DTO — `class-validator` + `class-transformer` + wspólne `configureApp(app)`

- **Decyzja:** Dodajemy `class-validator` i `class-transformer` do `@alert-cenowy/api` i włączamy globalny `ValidationPipe`:
  ```ts
  new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  })
  ```
- **Wspólna funkcja konfiguracyjna (`apps/api/src/configure-app.ts`):** Wywoływana identycznie w `main.ts` i w testach E2E (Supertest). Odczytuje `ConfigService` z kontenera DI (`app.get(ConfigService)`) i konfiguruje w jednym miejscu:
  1. `app.setGlobalPrefix('api')`,
  2. `app.use(cookieParser())`,
  3. `app.enableCors({ origin: authConfig.corsOrigins, credentials: true })` (parsowanie `CORS_ORIGIN` współdzieloną funkcją z `auth.config.ts`),
  4. `app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }))`.
  *(Ponieważ `AppModule` importuje globalny `ConfigModule.forRoot({ isGlobal: true, validate: validateAuthEnv })`, `app.get(ConfigService)` działa bez zmian zarówno w `main.ts`, jak i w testach `Test.createTestingModule({ imports: [AppModule] })`.)*
- **Szczegóły zachowania:**
  - `whitelist: true` + `forbidNonWhitelisted: true`: nadmiarowe/nieznane pola w DTO (`register`, `login`, np. `{ "role": "admin" }`) są odrzucane błędem `400 Bad Request`.
  - `transform: true` **bez** `enableImplicitConversion`: liczba `12345678` wysłana jako `password` nie zostanie po cichu skonwertowana do stringa — zwróci `400`.
  - Normalizacja `email`: `@Transform` wykonuje `trim().toLowerCase()` dla wartości typu `string` **przed** `@IsEmail()`, dzięki czemu `"  Jan.Kowalski@EXAMPLE.com  "` przechodzi walidację poprawnie. Dodatkowo `AuthService` powtarza idempotentną normalizację `trim().toLowerCase()`, aby być bezpiecznym przy bezpośrednich wywołaniach w testach jednostkowych.
  - **Brak `trim()` na haśle:** spacje w haśle są znaczącymi znakami i nie są usuwane.
  - `refresh` i `logout` nie deklarują `@Body()`, więc `ValidationPipe` nie wymusza ani nie odrzuca JSON body — ewentualne `refreshToken` w body jest ignorowane zgodnie z `REQ-AUTH-05`.
- **Uzasadnienie:** Zapewnia 100% zgodności między środowiskiem uruchomieniowym i testami Supertest oraz przygotowuje jednolity standard walidacji na **Etap 5** (`Watchers`).

### ADR-08: Wspólne kontrakty w `@alert-cenowy/shared`

- **Decyzja:** W `packages/shared/src/auth.ts` (re-eksportowanym przez `packages/shared/src/index.ts`) umieszczamy wyłącznie **czyste typy TypeScript i stałe polityki** — bez dodawania `class-validator` do `@alert-cenowy/shared` i **bez** ujawniania `refreshToken` w kontraktach odpowiedzi/żądań REST.
- **Alternatywy:**
  - Umieszczanie klas DTO z dekoratorami `class-validator` w `packages/shared/` — niepotrzebnie obciąża przyszły frontend (`apps/web/`) zależnościami backendowymi i `reflect-metadata`.
  - Zachowanie `AuthTokens` z polem `refreshToken` w `packages/shared/` — mogłoby zachęcać frontend do oczekiwania `refreshToken` w JSON body wbrew decyzji o ciasteczku `HttpOnly`.
- **Zawartość kontraktu `packages/shared/src/auth.ts`:**
  - Stałe: `AUTH_PASSWORD_MIN_LENGTH = 8`, `AUTH_PASSWORD_MAX_LENGTH = 128`, `AUTH_EMAIL_MAX_LENGTH = 254`, `AUTH_REFRESH_TOKEN_MAX_LENGTH = 2048` (wspólny limit długości chroniący m.in. przed gigantycznym nagłówkiem `Cookie`).
  - Interfejsy: `AuthUser`, `AuthResponse = { user: AuthUser; accessToken: string }`, `RegisterRequest`, `LoginRequest`.
  - **Usunięte względem poprzedniej wersji szkicu:** `RefreshTokenRequest`, `LogoutRequest` oraz `AuthTokens` (zastąpione wewnętrznym typem backendowym `IssuedTokenPair` w `apps/api/src/modules/auth/types/`).

### Zatwierdzone decyzje użytkownika (podsumowanie z `proposal.md`)

Wszystkie 5 decyzji z `proposal.md` jest zatwierdzonych i wiążących dla implementacji:

| # | Obszar | Zatwierdzona decyzja | Miejsce realizacji w architekturze |
| --- | --- | --- | --- |
| 1 | Transport `refreshToken` i CORS | Ciasteczko `HttpOnly` (`refresh_token`, `Path=/api/auth`, `SameSite=Strict`, `Secure` z `AUTH_COOKIE_SECURE`), brak `refreshToken` w JSON body + CORS z `credentials: true` i `CORS_ORIGIN` (zakaz `*`) | `configure-app.ts`, `auth.config.ts`, `auth.controller.ts`, `utils/refresh-token-cookie.ts`, `packages/shared/src/auth.ts` |
| 2 | Polityka siły hasła | Podejście NIST: `8..128` znaków (bez wymuszania arbitralnych znaków specjalnych) | `AUTH_PASSWORD_MIN_LENGTH`/`MAX_LENGTH` w `packages/shared/src/auth.ts`, `RegisterDto` |
| 3 | Model sesji | Wielosesyjność — nowe logowanie nie unieważnia innych sesji, `logout` unieważnia tylko bieżącą sesję | `AuthService.login()`, `AuthService.logout()`, tabela `refresh_tokens` (`1:N` do `users`) |
| 4 | Rejestracja | Od razu loguje — `201 Created` z `{ user, accessToken }` i ustawieniem ciasteczka `refresh_token` | `AuthService.register()`, `AuthController.register()` |
| 5 | TTL i biblioteka hashowania | `accessToken`: `15m`, `refreshToken`: `7d`; hashowanie: `argon2` (`argon2id`) | `auth.config.ts`, `TokenService`, `PasswordService` |

---

## 3. Struktura modułu i podział odpowiedzialności

```text
packages/shared/src/
├── index.ts                              # Re-eksport kontraktów health + platform + auth
└── auth.ts                               # Stałe długości (w tym AUTH_REFRESH_TOKEN_MAX_LENGTH=2048) i typy AuthUser, AuthResponse, RegisterRequest, LoginRequest

apps/api/src/
├── configure-app.ts                      # Wspólne: globalPrefix('api'), cookieParser(), enableCors({ origin, credentials: true }), ValidationPipe
├── main.ts                               # Wywołuje configureApp(app)
├── app.module.ts                         # ConfigModule (validate: validateAuthEnv) + PrismaModule + HealthModule + AuthModule
└── modules/auth/
    ├── auth.module.ts                    # Rejestruje JwtModule, kontroler, serwisy, guard; eksportuje JwtAuthGuard, TokenService
    ├── auth.config.ts                    # Walidacja env (fail-fast): JWT_*, AUTH_COOKIE_SECURE, CORS_ORIGIN (zakaz '*')
    ├── auth.controller.ts                # REST API: register, login, refresh, logout, me (ustawia/czyści ciasteczko HttpOnly)
    ├── auth.service.ts                   # Logika biznesowa (zwraca wewnętrzny AuthSessionResult), transakcje Prisma, reuse detection, P2002
    ├── password.service.ts               # argon2id hash/verify + cached verifyDummy (timing safety)
    ├── token.service.ts                  # sign/verify access i refresh (HS256, type, jti), sha256 hash
    ├── dto/
    │   ├── register.dto.ts               # email (trim+lowercase, IsEmail) + password (8..128)
    │   └── login.dto.ts                  # email (trim+lowercase, IsEmail) + password (non-empty, <=128)
    ├── utils/
    │   └── refresh-token-cookie.ts       # Stałe (nazwa, path), setRefreshTokenCookie, clearRefreshTokenCookie (bez maxAge!), extractRefreshTokenCookie (bez any)
    ├── guards/
    │   └── jwt-auth.guard.ts             # Bearer -> verify access JWT -> sprawdź UUID i istnienie w DB
    ├── decorators/
    │   └── current-user.decorator.ts     # Odczyt AuthUser z AuthenticatedRequest (bez any)
    └── types/
        ├── authenticated-request.ts      # AuthenticatedRequest extends Request { user?: AuthUser }
        ├── auth-session.ts               # Wewnętrzne: IssuedTokenPair, AuthSessionResult (z refreshToken i refreshExpiresAt)
        └── jwt-payload.ts                # AccessTokenPayload, RefreshTokenPayload
```

### Przepływ rotacji i *reuse detection* (ciasteczko `HttpOnly`)

```mermaid
sequenceDiagram
    participant C as "Klient API"
    participant AC as "AuthController"
    participant AS as "AuthService"
    participant TS as "TokenService"
    participant DB as "PostgreSQL (Prisma)"

    C->>AC: "POST /api/auth/refresh (Cookie: refresh_token=RT_1)"
    AC->>AC: "extractRefreshTokenCookie(req)"
    alt "Brak / pusty / > 2048 znakow"
        AC-->>C: "401 + Set-Cookie: refresh_token= (clear)"
    else "Poprawna dlugosc"
        AC->>AS: "refresh(RT_1)"
        AS->>TS: "verifyRefreshToken(RT_1)"
        TS-->>AS: "payload (sub, type='refresh', jti, exp)"
        AS->>TS: "hashRefreshToken(RT_1) [SHA-256]"
        TS-->>AS: "tokenHash"
        AS->>DB: "BEGIN TRANSACTION"
        DB-->>AS: "findUnique(tokenHash) + user"
        alt "Token nie istnieje / wygasl / brak usera"
            AS-->>AC: "UnauthorizedException (401)"
            AC-->>C: "401 + Set-Cookie: refresh_token= (clear)"
        else "Token zrotowany (revokedAt != null AND replacedById != null)"
            AS->>DB: "updateMany(userId, revokedAt=null -> revokedAt=now)"
            AS->>DB: "COMMIT TRANSACTION"
            AS-->>AC: "UnauthorizedException (401 reuse detected)"
            AC-->>C: "401 + Set-Cookie: refresh_token= (clear)"
        else "Token wylogowany (revokedAt != null AND replacedById == null)"
            AS->>DB: "COMMIT (bez ruszania innych sesji)"
            AS-->>AC: "UnauthorizedException (401)"
            AC-->>C: "401 + Set-Cookie: refresh_token= (clear)"
        else "Token aktywny (revokedAt == null)"
            AS->>TS: "issueTokenPair(user)"
            TS-->>AS: "AT_2, RT_2, expiresAt_2"
            AS->>DB: "create(RefreshToken_2)"
            AS->>DB: "updateMany(id=RefreshToken_1, revokedAt=null -> revokedAt=now, replacedById=id_2)"
            alt "count == 0 (wyscig rownoleglych zadan)"
                AS->>DB: "ROLLBACK (cofniecie RefreshToken_2)"
                AS->>DB: "check if RefreshToken_1 zostal zrotowany -> revokeAllForUser"
                AS-->>AC: "UnauthorizedException (401)"
                AC-->>C: "401 + Set-Cookie: refresh_token= (clear)"
            else "count == 1"
                AS->>DB: "COMMIT TRANSACTION"
                AS-->>AC: "AuthSessionResult (user, AT_2, RT_2, expiresAt_2)"
                AC-->>C: "200 { user, accessToken: AT_2 } + Set-Cookie: refresh_token=RT_2"
            end
        end
    end
```

---

## 4. Kontrakty REST API (`/api/auth/...`)

Wszystkie endpointy działają pod globalnym prefiksem `/api`. Wspólne kształty obiektów (`@alert-cenowy/shared`):

```ts
export interface AuthUser {
  id: string;        // UUID v4
  email: string;     // znormalizowany (lowercase, trimmed)
  createdAt: string; // ISO-8601 UTC
}

export interface AuthResponse {
  user: AuthUser;
  accessToken: string;
}
```

*(Pole `refreshToken` **nigdy** nie pojawia się w odpowiedzi JSON ani w żądaniu JSON.)*

Wewnętrzne typy backendowe (`apps/api/src/modules/auth/types/auth-session.ts`):

```ts
export interface IssuedTokenPair {
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: Date;
}

export interface AuthSessionResult {
  user: AuthUser;
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: Date;
}
```

Wspólny format nagłówków `Set-Cookie` dla ciasteczka `refresh_token`:
- **Ustawienie:** `refresh_token=<jwt>; Max-Age=<ttlSeconds>; Path=/api/auth; HttpOnly; SameSite=Strict` (oraz `; Secure`, gdy `AUTH_COOKIE_SECURE=true`).
- **Czyszczenie:** `refresh_token=; Path=/api/auth; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; SameSite=Strict` (oraz `; Secure`, gdy `AUTH_COOKIE_SECURE=true`; wywołanie `res.clearCookie` **bez `maxAge`**).

### 4.1. `POST /api/auth/register` (publiczny) — `REQ-AUTH-01`, `REQ-AUTH-02`

- **Nagłówki:** `Content-Type: application/json`
- **Request Body:**
  ```json
  { "email": "  Jan@Example.com ", "password": "BezpieczneHaslo123" }
  ```
- **Walidacja:** `email` po `trim().toLowerCase()` musi być poprawnym adresem e-mail (`<= 254` znaków); `password` musi być tekstem o długości `8..128` znaków; brak nieznanych pól.
- **Odpowiedzi:**
  - `201 Created`: JSON `AuthResponse` (`{ user: { id, email, createdAt }, accessToken }`) + nagłówek `Set-Cookie` ustawiający `refresh_token`.
  - `400 Bad Request`: niepoprawny e-mail, brak/zły typ/zła długość hasła, nieznane pola (bez `Set-Cookie`).
  - `409 Conflict`: `{ "statusCode": 409, "message": "An account with this email already exists", "error": "Conflict" }` (w tym przy równoległej rejestracji złapanej jako `P2002`, bez `Set-Cookie`).

### 4.2. `POST /api/auth/login` (publiczny) — `REQ-AUTH-03`

- **Nagłówki:** `Content-Type: application/json`
- **Request Body:**
  ```json
  { "email": "jan@example.com", "password": "BezpieczneHaslo123" }
  ```
- **Walidacja:** `email` po `trim().toLowerCase()` poprawnym e-mailem (`<= 254`); `password` niepustym tekstem (`<= 128` — bez ujawniania polityki min. długości przy logowaniu); brak nieznanych pól.
- **Odpowiedzi:**
  - `200 OK`: JSON `AuthResponse` (`{ user, accessToken }`) + nagłówek `Set-Cookie` ustawiający `refresh_token`.
  - `400 Bad Request`: brak pól, zły typ, niepoprawny format e-maila, nieznane pola (bez `Set-Cookie`).
  - `401 Unauthorized`: `{ "statusCode": 401, "message": "Invalid email or password", "error": "Unauthorized" }` — **identyczny** komunikat dla nieistniejącego e-maila i błędnego hasła (ochrona przed *user enumeration*, bez `Set-Cookie`).

### 4.3. `POST /api/auth/refresh` (publiczny) — `REQ-AUTH-05`

- **Nagłówki wejściowe:** `Cookie: refresh_token=<jwt-refresh-token>`
- **Request Body:** brak (ewentualne pole `refreshToken` w JSON body jest **ignorowane**).
- **Walidacja:** brak `RefreshTokenDto`. Kontroler odczytuje ciasteczko przez `extractRefreshTokenCookie(req)`. Brak, pusty ciąg (`trim().length === 0`) lub długość `> AUTH_REFRESH_TOKEN_MAX_LENGTH` (`2048`) skutkują natychmiastowym wyczyszczeniem ciasteczka i `401 Unauthorized`.
- **Odpowiedzi:**
  - `200 OK`: JSON `AuthResponse` (`{ user, accessToken }`) + nagłówek `Set-Cookie` ustawiający nowy, zrotowany `refresh_token` (`refreshToken_2 !== refreshToken_1`).
  - `401 Unauthorized`: `{ "statusCode": 401, "message": "Invalid or expired refresh token", "error": "Unauthorized" }` **+ nagłówek `Set-Cookie` czyszczący `refresh_token`** — dla **każdego** błędu: braku/pustego/zbyt długiego ciasteczka, błędnego podpisu, wygasłego tokena, `accessToken` w ciasteczku, nieistniejącego/usuniętego użytkownika, tokena wylogowanego lub zrotowanego (*reuse detection* dodatkowo unieważnia wszystkie pozostałe aktywne sesje tego użytkownika).

### 4.4. `POST /api/auth/logout` (publiczny, idempotentny) — `REQ-AUTH-06`

- **Nagłówki wejściowe:** opcjonalnie `Cookie: refresh_token=<jwt-refresh-token>`
- **Request Body:** brak (ewentualne body jest **ignorowane**).
- **Odpowiedzi:**
  - `204 No Content` (puste body) **+ nagłówek `Set-Cookie` czyszczący `refresh_token`**: **zawsze** — niezależnie od tego, czy ciasteczko było obecne, puste, `> 2048` znaków, czy zawierało token aktywny, już wylogowany, zrotowany, nieznany lub z błędnym podpisem (nie ujawnia stanu sesji). Jeśli ciasteczko istnieje, jest niepuste i ma długość `<= 2048`, token trafia do `AuthService.logout(token)`; dla aktywnego rekordu ustawia wyłącznie `revokedAt = now()` (`replacedById` pozostaje `null`).

### 4.5. `GET /api/auth/me` (chroniony: `JwtAuthGuard`) — `REQ-AUTH-07`

- **Nagłówki:** `Authorization: Bearer <accessToken>`
- **Request Body:** brak.
- **Odpowiedzi:**
  - `200 OK`: `AuthUser` (`{ id, email, createdAt }` — bez `passwordHash`).
  - `401 Unauthorized`: brak nagłówka `Authorization`, schemat inny niż `Bearer`, brak tokena po `Bearer `, niepoprawny podpis, wygasły token, `refreshToken` zamiast `accessToken`, `sub` niebędące poprawnym UUID lub usunięty użytkownik.

---

## 5. Model danych i migracja Prisma

### 5.1. Diagram encji (po Etapie 4)

```mermaid
erDiagram
    users ||--o{ watchers : "posiada (CASCADE)"
    users ||--o{ refresh_tokens : "posiada sesje (CASCADE)"
    refresh_tokens o|--o| refresh_tokens : "zastapiony przez (SET NULL)"

    users {
        uuid id PK
        string email UK
        string password_hash
        timestamp created_at
        timestamp updated_at
    }

    refresh_tokens {
        uuid id PK
        uuid user_id FK
        string token_hash UK
        timestamp expires_at
        timestamp revoked_at
        uuid replaced_by_id FK, UK
        timestamp created_at
    }

    watchers {
        uuid id PK
        uuid user_id FK
        string name
        marketplace_platform platform
        string query
        string search_url
        int min_price
        int max_price
        bool is_active
        timestamp created_at
        timestamp updated_at
    }
```

### 5.2. Zmiany w `apps/api/prisma/schema.prisma`

W modelu `User` dodajemy relację `refreshTokens RefreshToken[]`, a następnie nowy model `RefreshToken` (zgodnie z `REQ-DB-07` — nadal bez `Listing` i `PriceHistory`):

```prisma
model User {
  id            String         @id @default(uuid()) @db.Uuid
  email         String         @unique
  passwordHash  String         @map("password_hash")
  createdAt     DateTime       @default(now()) @map("created_at")
  updatedAt     DateTime       @updatedAt @map("updated_at")
  watchers      Watcher[]
  refreshTokens RefreshToken[]

  @@map("users")
}

model RefreshToken {
  id           String    @id @default(uuid()) @db.Uuid
  userId       String    @map("user_id") @db.Uuid
  tokenHash    String    @unique @map("token_hash")
  expiresAt    DateTime  @map("expires_at")
  revokedAt    DateTime? @map("revoked_at")
  replacedById String?   @unique @map("replaced_by_id") @db.Uuid
  createdAt    DateTime  @default(now()) @map("created_at")

  user          User          @relation(fields: [userId], references: [id], onDelete: Cascade)
  replacedBy    RefreshToken? @relation("RefreshTokenRotation", fields: [replacedById], references: [id], onDelete: SetNull)
  replacedToken RefreshToken? @relation("RefreshTokenRotation")

  @@index([userId, revokedAt])
  @@index([userId, expiresAt])
  @@map("refresh_tokens")
}
```

**Uwagi do indeksów i ograniczeń:**
- `token_hash` ma `UNIQUE` — gwarantuje brak duplikatów i szybki lookup dla `refresh` oraz `logout`.
- `replaced_by_id` jest opcjonalnym kluczem obcym (`UNIQUE`, `ON DELETE SET NULL`) wskazującym na nowy token powstały w rotacji:
  - `revoked_at IS NULL` -> token aktywny,
  - `revoked_at IS NOT NULL AND replaced_by_id IS NOT NULL` -> token unieważniony przez rotację (ponowne użycie uruchamia *reuse detection*),
  - `revoked_at IS NOT NULL AND replaced_by_id IS NULL` -> token wylogowany ręcznie lub unieważniony zbiorczo.
- Indeks `(user_id, revoked_at)` przyspiesza zbiorcze unieważnianie aktywnych sesji użytkownika przy *reuse detection*.
- Indeks `(user_id, expires_at)` wspiera wyszukiwanie i przyszłe czyszczenie wygasłych sesji per użytkownik.
- Klucz obcy `user_id` ma `ON DELETE CASCADE` — usunięcie użytkownika automatycznie usuwa jego sesje.

### 5.3. Strategia migracji i wpływ na istniejące testy bazy

- **Nazwa migracji:** `add_refresh_tokens` (wygenerowana przez `npm run prisma:migrate:dev -- --name add_refresh_tokens`, zatwierdzona w `apps/api/prisma/migrations/`).
- **Weryfikacja idempotentności:** `npm run prisma:migrate:deploy` zastosowane na czystej bazie tworzy `users`, `watchers`, `refresh_tokens` oraz enum `marketplace_platform`; ponowne uruchomienie jest no-op (`REQ-DB-05`).
- **Wpływ na `apps/api/test/database.e2e-spec.ts`:**
  - Istniejący test `contains only expected tables in public schema` musi zostać rozszerzony o asercję `expect(tableNames).toContain('refresh_tokens')` (nadal sprawdza brak `Listing`/`listings` oraz `PriceHistory`/`price_history`).
  - Należy dopisać testy integracyjne dla `REQ-DB-07`: wielosesyjność, duplikat `tokenHash` (`P2002`), obcy `userId` (`P2003`), kaskadowe usuwanie `refresh_tokens` dla `User A` bez wpływu na `User B`, oraz ustawienie `revokedAt` + `replacedById`.

---

## 6. Bezpieczeństwo, obsługa błędów i współbieżność

1. **Zero wycieków danych wrażliwych i higiena logów (`REQ-AUTH-08`):**
   - Każde zapytanie Prisma do `User` zwracane na zewnątrz używa jawnego `select: { id: true, email: true, createdAt: true }` — `passwordHash` nigdy nie opuszcza serwisu.
   - `AuthController` zwraca wyłącznie `{ user, accessToken }` — `refreshToken` trafia jedynie do nagłówka `Set-Cookie`.
   - `AuthService` nie zwraca surowych błędów Prisma ani stack trace'ów; znane błędy mapuje na standardowe wyjątki NestJS (`ConflictException`, `UnauthorizedException`).
   - Logi (`Logger`) **nigdy** nie zawierają haseł w postaci jawnej, `passwordHash`, `tokenHash`, surowych wartości `accessToken`/`refreshToken`, nagłówków **`Authorization`**, **`Cookie`**, **`Set-Cookie`** ani sekretów JWT. Przy *reuse detection* logujemy jedynie `warn('Refresh token reuse detected; all active user sessions revoked')` (bez tokena, bez ciasteczka i bez e-maila).
   - Plik `.env.example` otrzymuje wyłącznie nieprodukcyjne placeholdery dla `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `JWT_ACCESS_EXPIRES_IN`, `JWT_REFRESH_EXPIRES_IN`, `AUTH_COOKIE_SECURE` oraz `CORS_ORIGIN`. Plik `.env` pozostaje w `.gitignore`.
2. **Ochrona przed *user enumeration* i *timing attack*:**
   - Gdy użytkownik nie istnieje w `login()`, `AuthService` wywołuje `await this.passwordService.verifyDummy(password)`, które weryfikuje podane hasło względem jednorazowo wygenerowanego (przy starcie / leniwie w `PasswordService`) dummy hasha Argon2id o identycznych parametrach kosztu co prawdziwe hashe użytkowników.
   - Obie ścieżki (brak użytkownika i błędne hasło) wykonują porównywalną pracę CPU i zwracają identyczne `401 Unauthorized` z komunikatem `"Invalid email or password"`.
3. **Obsługa wyścigów (*race conditions*):**
   - **Równoległa rejestracja:** Nie polegamy na sprawdzeniu „najpierw `findUnique`, potem `create`”. Tworzymy użytkownika wprost (z `email` w `UNIQUE` constraint), a w przypadku `Prisma.PrismaClientKnownRequestError` (importowanego z `generated/prisma/client`!) z `code === 'P2002'` zwracamy `409 Conflict`. Rejestracja zapisuje `user` i pierwszy `refreshToken` w jednej transakcji (jeśli zapis tokena by się nie powiódł, nie zostaje konto bez sesji — uwaga: `signAsync` jest czysto CPU `<0.1 ms`).
   - **Równoległa rotacja tego samego refresh tokena:** Wewnątrz transakcji aktualizacja starego rekordu ma jawny warunek `where: { id: existing.id, revokedAt: null }`. Jeśli drugie równoległe żądanie zdążyło już zrotować/wylogować token, `updateMany` zwraca `count === 0` -> rzucamy wewnętrzny błąd wycofujący transakcję (usuwa nowo utworzony `RefreshToken_2`!), a następnie po złapaniu błędu sprawdzamy, czy rekord źródłowy został zrotowany (`replacedById !== null`); jeśli tak, wywołujemy `revokeAllActiveForUser(existing.userId)` (ochrona przed równoległym atakiem *replay*) i zwracamy `401 Unauthorized` (a `AuthController` czyści ciasteczko).
4. **Ochrona przed DoS na dużych payloadach i ciasteczkach:**
   - Limity `@MaxLength(128)` na haśle (również w `login`) oraz `AUTH_REFRESH_TOKEN_MAX_LENGTH = 2048` na wartości ciasteczka `refresh_token` w `refresh` i `logout` blokują przetwarzanie wielomegabajtowych ciągów w Argon2id / weryfikacji JWT / SHA-256.
5. **Bezpieczeństwo ciasteczka i CORS:**
   - `HttpOnly` blokuje odczyt `refresh_token` z JavaScriptu (ochrona przed kradzieżą przez XSS).
   - `SameSite=Strict` + zawężone `Path=/api/auth` ograniczają powierzchnię CSRF i sprawiają, że przeglądarka wysyła ciasteczko wyłącznie do `/api/auth/*`.
   - `CORS` wymaga jawnej listy originów z `CORS_ORIGIN` (`origin: '*'`, w tym wzorce z `*`, są odrzucane fail-fast przy starcie aplikacji) wraz z `credentials: true`.
   - `AUTH_COOKIE_SECURE` domyślnie przyjmuje wartość `NODE_ENV === 'production'` (wymusza `Secure` na produkcji, pozwala na HTTP w lokalnym dev i testach).
6. **Spójność obsługi błędów:**
   - Jeśli `payload.sub` w JWT nie spełnia wzorca UUID, `JwtAuthGuard` odrzuca token z `401` przed odpytaniem PostgreSQL (unikamy `500` na `P2023`).
   - W `AuthController.refresh` blok `try/catch` gwarantuje wyczyszczenie ciasteczka przed ponownym rzuceniem każdego `UnauthorizedException`.
7. **Brak regresji `/api/health` i `/api/health/ready` (`REQ-AUTH-09`):**
   - `HealthController` nie posiada `@UseGuards(JwtAuthGuard)`.
   - `HealthService` pozostaje niezależny od `AuthModule` i działa nawet przy awarii lub braku połączenia z PostgreSQL (np. `GET /api/health` nadal `200`).
8. **Brak komunikacji z OLX/Vinted:**
   - Moduł nie wykonuje żadnych zewnętrznych wywołań HTTP ani nie dotyka mechanizmów anty-botowych/CAPTCHA.

---

## 7. Strategia testowania

### 7.1. Testy jednostkowe (Jest)
- `apps/api/src/modules/auth/auth.config.spec.ts`: fail-fast przy braku sekretów, długości `< 32`, identycznych sekretach `access === refresh`, niepoprawnym TTL; domyślne `15m`/`7d`; `AUTH_COOKIE_SECURE` (`'true'`, `'false'`, domyślnie `NODE_ENV === 'production'`, błąd dla nieprawidłowej wartości); `CORS_ORIGIN` (domyślne `http://localhost:5173`, jeden lub wiele originów rozdzielonych przecinkami z `trim()`, **odrzucenie `*`** i wzorców wildcard, odrzucenie błędnego URL / ścieżki).
- `apps/api/src/modules/auth/utils/refresh-token-cookie.spec.ts`: `extractRefreshTokenCookie` (poprawny string, brak `req.cookies`, `null`, wartość niebędąca stringiem — bezpieczne zawężanie bez `any`), `setRefreshTokenCookie` (`httpOnly: true`, `sameSite: 'strict'`, `path: '/api/auth'`, `secure`, wyliczone `maxAge`), `clearRefreshTokenCookie` (`httpOnly: true`, `sameSite: 'strict'`, `path: '/api/auth'`, `secure`, **brak pola `maxAge`**).
- `apps/api/src/modules/auth/password.service.spec.ts`: różny `passwordHash` dla identycznych haseł, `verify` true/false, obsługa haseł `8` i `128` znaków (brak obcinania jak w bcrypt!), poprawne działanie `verifyDummy`.
- `apps/api/src/modules/auth/token.service.spec.ts`: generowanie dwóch różnych tokenów z `sub`, `type`, `jti`, `iat`, `exp`; odrzucenie zamienności (`access` jako `refresh` i odwrotnie); odrzucenie tokena podpisanego obcym kluczem lub zmodyfikowanego; deterministyczne `hashRefreshToken` (64 znaki hex).
- `apps/api/src/modules/auth/auth.service.spec.ts`: `register` (normalizacja, `P2002 -> 409`, zwrot `AuthSessionResult`), `login` (`verifyDummy` przy braku konta, identyczny komunikat `401`), `refresh` (rotacja, *reuse detection* z **commitem** przed rzuceniem `401`, wylogowany token bez unieważniania innych sesji, wyścig `count === 0`), `logout` (idempotentność, `replacedById` pozostaje `null`).
- `apps/api/src/modules/auth/auth.controller.spec.ts`: `register`/`login`/`refresh` ustawiają ciasteczko i zwracają wyłącznie `{ user, accessToken }` (bez `refreshToken`); `refresh` czyści ciasteczko dla braku, pustej wartości, `> 2048` znaków oraz każdego `UnauthorizedException` z serwisu; `logout` zawsze czyści ciasteczko i pomija `AuthService.logout` dla brakującego/pustego/`> 2048` tokena.
- `apps/api/src/modules/auth/guards/jwt-auth.guard.spec.ts` oraz `decorators/current-user.decorator.spec.ts`: brak/błędny nagłówek `Authorization`, `refresh` zamiast `access`, zły format UUID `sub`, usunięty użytkownik, brak `request.user` w dekoratorze.

### 7.2. Testy API E2E (Jest + Supertest + prawdziwy PostgreSQL)
- **Konfiguracja środowiska testów (`apps/api/test/setup-env.ts` podpięty w `apps/api/test/jest-e2e.json`):** ustawia tymczasowe, testowe `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `AUTH_COOKIE_SECURE='false'` i `CORS_ORIGIN='http://localhost:5173'` wyłącznie gdy nie są zdefiniowane w `process.env`, dzięki czemu testy nie wymagają lokalnego `.env`.
- **`apps/api/test/auth.e2e-spec.ts`:** pełne pokrycie `REQ-AUTH-01`..`REQ-AUTH-08`:
  - rejestracja, normalizacja, duplikat i równoległy wyścig `409` (bez `Set-Cookie`), `400` z `forbidNonWhitelisted` (bez `Set-Cookie`),
  - logowanie i *user enumeration* (identyczne `401`, bez `Set-Cookie`),
  - weryfikacja `Set-Cookie` na `register`, `login`, `refresh` (`refresh_token=...`, `HttpOnly`, `SameSite=Strict`, `Path=/api/auth`, `Max-Age`, brak `Secure` przy `AUTH_COOKIE_SECURE=false` oraz osobny przypadek z `AUTH_COOKIE_SECURE=true` potwierdzający obecność `; Secure`),
  - **brak `refreshToken`** w JSON body wszystkich odpowiedzi (`register`, `login`, `refresh`),
  - `refresh` bez wymaganego JSON body z ciasteczkiem `Cookie: refresh_token=...`: rotacja (nowe ciasteczko `!=` stare), *reuse detection* (unieważnienie innych sesji + czyszczenie ciasteczka), ignorowanie `refreshToken` przesłanego w JSON body,
  - **czyszczenie ciasteczka na każdym `401` z `refresh`** (brak ciasteczka, puste, `> 2048` znaków, niepoprawny podpis, wygasły token, `accessToken`, wylogowany, zrotowany, usunięty user),
  - `logout` bez JSON body: `204` + czyszczenie ciasteczka + izolacja sesji + idempotentność (również bez ciasteczka, z pustym, `> 2048` znaków, nieznanym lub niepoprawnym tokenem),
  - `me` i izolacja A vs B, usunięty user -> `401`,
  - **CORS:** preflight `OPTIONS` oraz rzeczywiste żądanie z dozwolonego origina zwracają `Access-Control-Allow-Credentials: true` i dokładny origin (nigdy `*`); żądanie z niedozwolonego origina nie dostaje zezwalającego `Access-Control-Allow-Origin`,
  - brak wrażliwych danych (`passwordHash`, `password`, `refreshToken`, `tokenHash`, sekrety, stack trace) w odpowiedziach.
- **`apps/api/test/database.e2e-spec.ts`:** rozszerzenie testu tabel o `refresh_tokens` (`REQ-DB-05`) oraz nowe testy integralności `RefreshToken` (`REQ-DB-07`).
- **`apps/api/test/health.e2e-spec.ts`:** potwierdzenie braku regresji na `/api/health` i `/api/health/ready` (`REQ-AUTH-09`).
- **Sprzątanie danych:** unikalne e-maile `test-auth-<uuid>@example.local` i usuwanie utworzonych użytkowników w `afterEach` (kaskada czyści też `refresh_tokens`).

### 7.3. Testy Playwright E2E i QA
- **`playwright.config.ts`:** w `webServer.env` przekazać fallbacki testowe dla `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `AUTH_COOKIE_SECURE: 'false'` oraz `CORS_ORIGIN: 'http://localhost:5173'` (z możliwością nadpisania przez `process.env`), aby `npm run test:e2e:pw` startowało poprawnie bez `.env` (również w CI z `NODE_ENV=production`).
- **`e2e/auth.spec.ts`:** ze względu na brak `apps/web/` wykorzystujemy `APIRequestContext` (`request`) do smoke-testu pełnego cyklu opartego na ciasteczku `HttpOnly` (`register` z weryfikacją `Set-Cookie` i braku `refreshToken` w JSON body -> `me` -> `refresh` z rotacją ciasteczka -> `logout` z czyszczeniem ciasteczka -> `refresh`/`me` `401`), weryfikacji nagłówków CORS (`Access-Control-Allow-Credentials: true`) oraz sprawdzenia, że `/api/health` i `/api/health/ready` nadal odpowiadają `200` bez tokena.
- **QA na `localhost`:** uruchomienie API na `localhost`, sprawdzenie odpowiedzi endpointów (`/api/auth/me` bez tokena -> `401`, `/api/health` i `/api/health/ready` -> `200`, przebieg `register/login/refresh/logout` z weryfikacją `Set-Cookie`, braku `refreshToken` w body i CORS), zapis dowodów w `openspec/changes/add-jwt-auth/test-evidence/` oraz raportu `qa-report.md`.

### 7.4. Ryzyka i środki zaradcze

| Ryzyko | Prawdopodobieństwo / Wpływ | Środek zaradczy |
| --- | --- | --- |
| Brak prebuildu `argon2` lub błąd w `npm run audit` na Node `v24.24.0` | Średnie / Wysokie | Zweryfikować instalację + `npm run audit` w pierwszym kroku implementacji; w razie problemu przejść na `node:crypto` `scrypt` wewnątrz `PasswordService`. |
| Fail-fast konfiguracji JWT / `AUTH_COOKIE_SECURE` / `CORS_ORIGIN` psuje start testów E2E i Playwright bez `.env` | Wysokie / Średnie | Dostarczyć testowe wartości w `apps/api/test/setup-env.ts` i `playwright.config.ts` (nigdy w `apps/api/src/`). |
| `AUTH_COOKIE_SECURE=true` (np. gdy `NODE_ENV=production` w CI) blokuje testowanie ciasteczek po HTTP | Średnie / Średnie | Jawne `AUTH_COOKIE_SECURE: 'false'` w `setup-env.ts` i `playwright.config.ts`; osobny test potwierdzający `; Secure` dla `'true'`. |
| Ostrzeżenie Express v5 przy `res.clearCookie` z opcją `maxAge` | Średnie / Niskie | `clearRefreshTokenCookie` jawnie pomija `maxAge` i zachowuje `httpOnly`, `secure`, `sameSite`, `path`; pokryte testem jednostkowym. |
| Rzucenie wyjątku wewnątrz `$transaction` wycofuje *reuse detection* | Średnie / Krytyczne | Zwracać `{ status: 'reuse_detected' }` z transakcji i rzucać `UnauthorizedException` dopiero po jej commicie; pokryć testem E2E. |
| Import `Prisma` z `@prisma/client` zamiast `generated/prisma/client` | Średnie / Średnie | Importować `Prisma` wyłącznie z `../../generated/prisma/client` (spójnie z Prisma 7). |
| Przenikanie `any` z `req.cookies`, `request.user` lub `@Transform` w `eslint` | Średnie / Niskie | Jawne typy `AuthenticatedRequest`, `AuthUser`, `({ value }: { value: unknown })` oraz `extractRefreshTokenCookie` traktujący `req.cookies` jako `unknown`. |
| Niedopasowanie atrybutów ciasteczka przy czyszczeniu (`path`/`secure`/`sameSite`) | Średnie / Średnie | Wspólne stałe i bazowy builder opcji w `utils/refresh-token-cookie.ts` używany zarówno przez `setRefreshTokenCookie`, jak i `clearRefreshTokenCookie`. |
| Różnice konfiguracji (`cookieParser`, `CORS`, `ValidationPipe`) między `main.ts` a testami E2E | Średnie / Średnie | Wspólny helper `configureApp(app)` pobierający `ConfigService` z `app.get(ConfigService)`, używany w `main.ts` i `*.e2e-spec.ts`. |
| Przypadkowy wyciek `Cookie` / `Set-Cookie` / `Authorization` w logach | Średnie / Wysokie | Zakaz logowania nagłówków i tokenów w całym module (i brak middleware logującego surowe nagłówki). |
| Brak automatycznego czyszczenia wygasłych rekordów `refresh_tokens` | Niskie / Niskie | Indeks `(user_id, expires_at)` jest gotowy; okresowy job czyszczący dojdzie razem z harmonogramem (Etap 9). |

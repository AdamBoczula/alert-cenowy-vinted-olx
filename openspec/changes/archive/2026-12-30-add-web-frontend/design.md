# Design: Aplikacja frontendowa `apps/web` (`add-web-frontend`)

## 1. Kontekst i przegląd architektury

Etap 4 dostarczył bezpieczne API autentykacji (`apps/api/src/modules/auth/`) z krótkotrwałym `accessToken` w JSON body oraz `refreshToken` w ciasteczku `HttpOnly; SameSite=Strict; Path=/api/auth` z rotacją i *reuse detection*. Etap 4.5 udokumentował kontrakty w Swaggerze (`/api/docs`).

Celem zmiany **Etap 4.6** jest dodanie oddzielnej aplikacji SPA `apps/web/` (`@alert-cenowy/web`), która komunikuje się z backendem wyłącznie przez REST API (`/api/...`) i współdzieli kontrakty danych oraz stałe walidacyjne z pakietem `@alert-cenowy/shared`.

### Zatwierdzony stos `apps/web/`

- **UI / Build:** React 19 + Vite + TypeScript (`strict: true`, dziedziczący z `tsconfig.base.json`)
- **Style:** Tailwind CSS v4 (`@tailwindcss/vite`)
- **Routing:** React Router v8 (`react-router` `^8.5.5`, tryb SPA)
  - *Doprecyzowanie z Code Review 1/3:* pozostajemy świadomie przy `react-router` v8 (`^8.5.5`). Wymagania `engines` (`node >=22.22.0`) i `peerDependencies` (`react/react-dom >=19.2.7`) są spełnione przez środowisko projektu (Node `v24.24.0`, React `^19.3.1`), aplikacja korzysta wyłącznie ze stabilnego deklaratywnego API SPA (`BrowserRouter`, `Routes`, `Route`, `Navigate`, `Outlet`, `Link`, `useNavigate`, `MemoryRouter` — bez niestabilnych flag RSC), a cały build, `npm audit`, testy unit/E2E i QA przechodzą na zielono. Uwaga na Etap 10 (Docker/CI): obraz bazowy musi używać Node `>=22.22.0` (docelowo `node:24-alpine`, zgodnie z lokalnym `v24.24.0`).
- **HTTP / Server state:** lekki wrapper na natywny `fetch` (`apiClient`) + `@tanstack/react-query`
- **Formularze:** `@tanstack/react-form` (`useForm`) połączony z `useMutation` w wydzielonych hookach `useLoginForm.ts` i `useRegisterForm.ts`
- **Tłumaczenia (i18n):** `i18next` + `react-i18next` (typowany słownik `src/i18n/locales/pl.json` + `src/i18n/i18next.d.ts`, gotowy pod przyszłe języki)
- **Sesja:** `AuthProvider` (`AuthProvider.tsx` + `authContext.ts` + `useAuth.ts`, rozdzielone ze względu na `react-refresh/only-export-components` oraz spójność nazw na systemach *case-insensitive*) przechowujący `user` i `accessToken` wyłącznie w pamięci RAM (zakaz `localStorage`/`sessionStorage`) + cichy bootstrap przez `POST /api/auth/refresh`
- **Testy:** Vitest + React Testing Library + `jsdom` (unit/komponentowe) oraz Playwright (E2E w istniejącym `e2e/` i `playwright.config.ts`)

### Architektura komunikacji (same-origin)

```mermaid
flowchart LR
    Browser["Przeglądarka (Chromium / user)"]
    subgraph DevOrE2E["Dev (5173) / Playwright preview (4173)"]
        Web["Vite server / preview (@alert-cenowy/web)"]
    end
    Api["NestJS API (@alert-cenowy/api)\n127.0.0.1:3000 (dev) / 127.0.0.1:3100 (E2E)"]
    Db[("PostgreSQL")]

    Browser -- "GET / /login /register" --> Web
    Browser -- "REST /api/* + Cookie refresh_token (SameSite=Strict)" --> Web
    Web -- "Proxy /api/* -> API_BASE_URL" --> Api
    Api --> Db
```

W przyszłym wdrożeniu produkcyjnym (Etap 10 — Docker/Nginx) rolę proxy przejmie Nginx serwujący zbudowany katalog `apps/web/dist` i przekierowujący `/api/` do kontenera `api:3000` na jednym originie HTTPS (`AUTH_COOKIE_SECURE=true`).

---

## 2. Decyzje architektoniczne (ADR)

### ADR-1: Dualny build CJS + ESM w `@alert-cenowy/shared`

- **Kontekst:** Obecny `packages/shared/tsconfig.json` buduje wyłącznie CommonJS (`dist/index.js`). `apps/api` (NestJS) i Jest (`ts-jest` w `apps/api` oraz `packages/shared`) działają na CommonJS, natomiast `apps/web` (Vite / Rollup / Vitest) jest natywnie środowiskiem ESM. Linkowane w npm workspaces pakiety CJS nie zawsze są poprawnie pre-bundlowane przez Vite (`optimizeDeps`), co prowadzi do błędów nazwanych eksportów runtime w `vite dev` lub `vite build`.
- **Decyzja:** Konfigurujemy **dualny build CJS + ESM** w `packages/shared` wyłącznie za pomocą TypeScript (`tsc`), bez dodawania nowego bundlera, oraz eksportujemy oba formaty przez mapę `exports` w `packages/shared/package.json`:
  - `packages/shared/package.json` pozostaje domyślnie CommonJS (brak `"type": "module"` na poziomie pakietu — brak wpływu na `ts-jest`),
  - `tsconfig.build.json` buduje CJS do `dist/cjs/` (`"module": "commonjs"`, `"declaration": true`),
  - `tsconfig.build.esm.json` (extends `./tsconfig.build.json`) buduje ESM do `dist/esm/` (`"module": "ES2022"`, `"moduleResolution": "bundler"`, `"declaration": true`),
  - skrypt `build` czyści `dist/`, uruchamia oba `tsc` i zapisuje `dist/esm/package.json` z `{"type": "module"}` (oraz `dist/cjs/package.json` z `{"type": "commonjs"}` dla jednoznaczności),
  - mapa `exports`:
    ```json
    "main": "./dist/cjs/index.js",
    "module": "./dist/esm/index.js",
    "types": "./dist/cjs/index.d.ts",
    "sideEffects": false,
    "exports": {
      ".": {
        "import": {
          "types": "./dist/esm/index.d.ts",
          "default": "./dist/esm/index.js"
        },
        "require": {
          "types": "./dist/cjs/index.d.ts",
          "default": "./dist/cjs/index.js"
        }
      }
    }
    ```
  - w `packages/shared/src/index.ts` zmieniamy re-eksporty względne na jawne rozszerzenie `.js` (np. `export * from './auth.js'`, oraz analogicznie dla `./api-error.js` — patrz ADR-4), aby wygenerowany ESM działał nie tylko w Vite/Vitest, ale również bezpośrednio w Node.js ESM.
  - **Uwaga implementacyjna dla `ts-jest`:** `tsc` w trybie `commonjs` poprawnie rozwiązuje `./auth.js` -> `./auth.ts`, natomiast w `packages/shared/package.json` w sekcji `jest` należy dodać (lub zweryfikować testem `npm run test:shared`):
    ```json
    "moduleNameMapper": {
      "^(\\.{1,2}/.*)\\.js$": "$1"
    }
    ```
- **Alternatywy:**
  1. *Alias Vite bezpośrednio na `packages/shared/src/index.ts`:* odrzucony — łamie granice pakietów workspace, pomija kontrakt `dist/` i komplikuje spójność `tsconfig` / ESLint.
  2. *Przejście `packages/shared` na czysty ESM (`"type": "module"`):* odrzucone — psuje `apps/api` (NestJS CommonJS) i konfigurację Jest/`ts-jest`.
  3. *Dodanie bundlera (`tsup` / `unbuild`):* odrzucone — zbędna zależność devDependencies i większa powierzchnia `npm audit` dla małego pakietu kontraktów.
  4. *Poleganie na `vite.optimizeDeps.include`:* odrzucone — kruche dla symlinków w npm workspaces oraz przy dodawaniu nowych stałych runtime.
- **Uzasadnienie i wpływ:** Czyste rozdzielenie CJS/ESM na poziomie standardu Node.js `exports`. `apps/api` nadal konsumuje CommonJS bez żadnych zmian importów, a `apps/web` (dev, build produkcyjny i Vitest) konsumuje natywny ESM z pełnym tree-shakingiem i typami.

---

### ADR-2: Same-origin proxy `/api` w Vite (`dev` i `preview`) dla ciasteczka `SameSite=Strict`

- **Kontekst:** Backend w `apps/api/src/modules/auth/utils/refresh-token-cookie.ts` ustawia ciasteczko `refresh_token` z flagami `HttpOnly; SameSite=Strict; Path=/api/auth` (oraz `Secure` zależnym od `AUTH_COOKIE_SECURE`). Jednocześnie:
  - `localhost` i `127.0.0.1` są przez przeglądarki traktowane jako **różne witryny (*cross-site*)**, więc wysłanie żądania z `http://localhost:5173` do `http://127.0.0.1:3000` **zablokuje** ciasteczko `SameSite=Strict`,
  - nawet `http://localhost:5173` -> `http://localhost:3000` jest *cross-origin* (wymaga preflight `OPTIONS`, `credentials: true` i ścisłego dopasowania `CORS_ORIGIN`).
  - W `playwright.config.ts` backend E2E działa na `http://127.0.0.1:3100`, a domyślny `CORS_ORIGIN` to `http://localhost:5173`.
- **Decyzja:** Przyjmujemy architekturę **same-origin z proxy `/api`** zarówno w lokalnym dev, jak i w Playwright E2E (identycznie jak docelowy Nginx w Etapie 10):
  - `apiClient` domyślnie używa pustego prefiksu `VITE_API_BASE_URL = ''` (wywołuje relatywne ścieżki `/api/...`).
  - W `apps/web/vite.config.ts` definiujemy współdzielony obiekt `apiProxy`:
    ```ts
    const apiProxyTarget =
      process.env.VITE_API_PROXY_TARGET ?? 'http://127.0.0.1:3000';
    const apiProxy = {
      '/api': {
        target: apiProxyTarget,
        changeOrigin: false,
      },
    };
    ```
    i przypisujemy go jawnie zarówno do `server.proxy`, jak i do `preview.proxy` (nie polegamy na domyślnym dziedziczeniu w Vite).
  - **Spójność hostname:**
    - `dev:web`: przeglądarka otwiera `http://localhost:5173` -> żądania idą na `http://localhost:5173/api/*` -> proxy przekierowuje do `http://127.0.0.1:3000`. Ciasteczko `Set-Cookie` jest host-only (bez atrybutu `Domain`), więc zostaje zapisane na `localhost` i automatycznie wysyłane przy `SameSite=Strict`.
    - `Playwright E2E`: `vite preview --host 127.0.0.1 --port 4173 --strictPort` z `VITE_API_PROXY_TARGET=http://127.0.0.1:3100`. Testy UI (`e2e/web.spec.ts`) łączą się z `http://127.0.0.1:4173` — ciasteczko jest host-only na `127.0.0.1`, `SameSite=Strict`. Zero konfliktu `localhost` vs `127.0.0.1`.
    - **Zabezpieczenie istniejących testów E2E:** domyślny `use.baseURL` w `playwright.config.ts` **pozostaje** `http://127.0.0.1:3100` (API), dzięki czemu `e2e/health.spec.ts`, `e2e/auth.spec.ts` (w tym test CORS na `http://localhost:5173`) oraz `e2e/swagger.spec.ts` (`/api/docs`) działają bez żadnych modyfikacji.
  - Opcjonalna zmienna `VITE_API_BASE_URL` pozostaje wspierana w `apiClient` wyłącznie jako świadomy escape hatch (np. gdyby ktoś chciał ręcznie przetestować tryb cross-origin z `CORS_ORIGIN`), ale nie jest używana w domyślnej konfiguracji dev/E2E/prod.
  - `vite preview` służy **wyłącznie** do lokalnej weryfikacji i Playwright E2E — nie jest serwerem produkcyjnym (tym będzie Nginx w Etapie 10).
- **Alternatywy:**
  1. *Bezpośredni `VITE_API_BASE_URL=http://localhost:3000` + `CORS_ORIGIN`:* odrzucony jako domyślny — naraża na pułapkę `localhost` vs `127.0.0.1`, generuje zbędne preflighty `OPTIONS` i odbiega od topologii produkcyjnej (Nginx reverse proxy).
- **Uzasadnienie i wpływ:** Eliminuje całą klasę problemów z `SameSite=Strict`, `CORS_ORIGIN` i różnicą `localhost`/`127.0.0.1`, zachowując 100% zgodności z docelową architekturą produkcyjną.

---

### ADR-3: Algorytm *single-flight refresh* na `401` z licznikiem epoki sesji (`sessionEpoch`)

- **Kontekst:** Backend implementuje rotację refresh tokenów z *reuse detection*: jeśli dwa równoległe żądania wyślą ten sam (właśnie zrotowany) token w `POST /api/auth/refresh`, backend uzna to za kradzież i unieważni **wszystkie** sesje użytkownika. Dodatkowo:
  - w React 19 `<StrictMode>` w trybie dev efekty (`useEffect`) uruchamiają się dwukrotnie, co mogłoby wyzwolić dwa równoległe `POST /api/auth/refresh` podczas bootstrapu,
  - jeśli użytkownik kliknie „Wyloguj” w trakcie trwającego refreshu, opóźniona odpowiedź `200 OK` z `/api/auth/refresh` mogłaby błędnie ponownie zalogować użytkownika (race condition).
- **Decyzja:** Zamykamy logikę w czystym, niezależnym od Reacta module `apps/web/src/lib/api/apiClient.ts` (fabryka `createApiClient(options)` ułatwiająca izolowane testy Vitest + instancja `apiClient` używana przez aplikację):

  **Stan wewnętrzny `apiClient`:**
  - `refreshPromise: Promise<AuthResponse> | null = null`
  - `sessionEpoch: number = 0` (inkrementowany przy jawnym `logout`, `login`, `register` lub wymuszonym wyczyszczeniu sesji)
  - wstrzyknięty interfejs `AuthSessionBridge`:
    - `getAccessToken(): string | null`
    - `onSessionRefreshed(session: AuthResponse): void`
    - `onSessionExpired(): void`

  **Warunki wykluczenia z automatycznego refreshu:**
  Funkcja `isAuthEndpoint(path)` normalizuje ścieżkę (usuwa `VITE_API_BASE_URL`, query string, hash oraz ewentualny prefiks `/api`) i zwraca `true` dla:
  - `/auth/login`
  - `/auth/register`
  - `/auth/refresh`
  - `/auth/logout`

  **Dokładny algorytm `request<T>(path, options)`:**
  1. Buduje URL (`${baseUrl}${path}`), ustawia `credentials: 'include'`, `Accept: 'application/json'`, a dla body obiektowego `Content-Type: application/json` i `JSON.stringify(body)`.
  2. Zapisuje `requestToken = authBridge.getAccessToken()`. Jeśli nie jest `null` i żądanie nie jest wyłączone (np. jawna opcja `skipAuth: true` dla publicznych `/health*` lub brak tokena), dołącza nagłówek `Authorization: Bearer ${requestToken}`.
  3. Wykonuje `fetch(...)`. W przypadku błędu sieciowego/timeoutu rzuca `ApiError` (`isNetworkError: true`, `statusCode: 0`).
  4. Jeśli odpowiedź ma `2xx`: parsuje JSON (dla `204 No Content` lub pustego body zwraca `undefined`).
  5. Jeśli odpowiedź to `401 Unauthorized`:
     - jeśli `hasRetried === true` **lub** `isAuthEndpoint(path)` **lub** `options.skipAuth === true`: parsuje ciało błędu i rzuca `ApiError`.
     - **Optymalizacja nieaktualnego tokena:** sprawdza `latestToken = authBridge.getAccessToken()`. Jeśli `latestToken !== null && requestToken !== null && latestToken !== requestToken`, token został już w międzyczasie odświeżony przez inne żądanie -> ponawia bieżące żądanie dokładnie raz (`hasRetried: true`) z `latestToken`, **bez** kolejnego wywołania `/auth/refresh`.
     - W przeciwnym razie wywołuje `await refreshSession()`:
       - jeśli `refreshPromise` już istnieje -> zwraca istniejącą obietnicę (*single-flight*),
       - w przeciwnym razie zapisuje `capturedEpoch = sessionEpoch` i tworzy `currentPromise`:
         1. Wysyła `POST /api/auth/refresh` z `credentials: 'include'` i bez JSON body (`skipAuth: true`).
         2. W przypadku `200 OK`: sprawdza `if (capturedEpoch !== sessionEpoch)` — jeśli epoka uległa zmianie (np. użytkownik się wylogował lub zalogował na inne konto), **odrzuca wynik** i rzuca kontrolowany błąd `SessionStaleError` (nie wywołuje `onSessionRefreshed`!). Jeśli epoka jest zgodna, wywołuje `authBridge.onSessionRefreshed(session)` i zwraca `session`.
         3. W przypadku błędu: jeśli `capturedEpoch === sessionEpoch`, wywołuje `authBridge.onSessionExpired()` (dla `401` czyści sesję i cache; patrz też `bootstrap` niżej) i przekazuje błąd dalej.
         4. W bloku `finally`: `if (refreshPromise === currentPromise) { refreshPromise = null; }` (nigdy nie kasuje nowszej obietnicy utworzonej w kolejnej epoce).
     - Po udanym `refreshSession()` sprawdza ponownie `capturedEpoch === sessionEpoch` i ponawia oryginalne żądanie **dokładnie raz** (`hasRetried: true`) z nowym `accessToken`.
  6. Dla pozostałych kodów `>= 400`: parsuje odpowiedź do `ApiError` (patrz ADR-4).

  **Integracja z bootstrapem i `logout` (ochrona przed React 19 `StrictMode`):**
  - Cichy bootstrap w `AuthContext` wywołuje tę samą metodę `apiClient.refreshSession({ notifyOnFailure: false })`, więc podwójny `useEffect` w `<StrictMode>` współdzieli **dokładnie jedno** żądanie `POST /api/auth/refresh` i nie wyzwala backendowego *reuse detection*.
  - `login()` / `register()` / `logout()` wywołują `apiClient.advanceSessionEpoch()` (inkrementacja `sessionEpoch`, odłączenie od starego `refreshPromise`), aby żadna zaległa odpowiedź refreshu nie nadpisała nowej sesji ani stanu wylogowania.
  - Podczas `logout()` stan w pamięci RAM i cache `QueryClient` są czyszczone w bloku `finally` niezależnie od wyniku `POST /api/auth/logout` (*fail-safe logout*).

```mermaid
sequenceDiagram
    participant Q1 as Żądanie A (/api/auth/me)
    participant Q2 as Żądanie B (przyszły zasób)
    participant C as apiClient (RAM + sessionEpoch)
    participant API as NestJS /api

    Note over C: sessionEpoch = 1, accessToken = T1 (wygasły)
    par Równoległe 401
        Q1->>API: GET /api/auth/me (Bearer T1)
        Q2->>API: GET /api/watchers (Bearer T1)
        API-->>Q1: 401 Unauthorized
        API-->>Q2: 401 Unauthorized
    end
    Q1->>C: refreshSession() [capturedEpoch=1]
    C->>API: POST /api/auth/refresh (Cookie refresh_token)
    Q2->>C: refreshSession() -> dołącza do istniejącego refreshPromise
    API-->>C: 200 OK { user, accessToken: T2 } + Set-Cookie (rotacja)
    C->>C: capturedEpoch === sessionEpoch (1 === 1) -> zapisz T2
    C-->>Q1: T2
    C-->>Q2: T2
    par Jednokrotne ponowienie
        Q1->>API: GET /api/auth/me (Bearer T2, hasRetried=true)
        Q2->>API: GET /api/watchers (Bearer T2, hasRetried=true)
        API-->>Q1: 200 OK
        API-->>Q2: 200 OK
    end
```

```mermaid
sequenceDiagram
    participant Q1 as Żądanie A
    participant U as Użytkownik (Wyloguj)
    participant C as apiClient (sessionEpoch)
    participant API as NestJS /api

    Note over C: sessionEpoch = 1
    Q1->>C: 401 -> refreshSession() [capturedEpoch=1]
    C->>API: POST /api/auth/refresh
    U->>C: logout() -> advanceSessionEpoch() (epoch = 2), czyści RAM + QueryCache
    U->>API: POST /api/auth/logout
    API-->>C: 200 OK { user, accessToken: T2 } (spóźniona odpowiedź)
    C->>C: capturedEpoch (1) !== sessionEpoch (2) -> ODRZUĆ T2!
    C-->>Q1: rzuć błąd (bez przywracania sesji, bez retry)
```

- **Alternatywy:**
  1. *Kolejkowanie ręczne tablicą callbacków `failedQueue`:* odrzucone — bardziej podatne na wycieki i błędy obsługi błędów niż współdzielony `Promise` (`refreshPromise`).
  2. *Axios + interceptory:* odrzucone — dodatkowa zależność, użytkownik zatwierdził lekki wrapper na natywny `fetch`.
  3. *Wywołanie bootstrapu przez osobny `fetch` poza `apiClient`:* odrzucone — nie chroniłoby przed podwójnym wywołaniem w React 19 `StrictMode` (ryzyko fałszywego *reuse detection*).
- **Uzasadnienie i wpływ:** Minimalny, edukacyjny kod (~150 linii), w pełni odporny na wyścigi (równoległe `401`, React 19 `StrictMode`, wylogowanie w locie) i łatwy do pokrycia testami jednostkowymi w Vitest z mockowanym `fetch`.

---

### ADR-4: Współdzielony kontrakt `ApiErrorResponse` i brak duplikacji stałych walidacyjnych

- **Kontekst:** Analiza `packages/shared/src/` wykazała, że istnieją już wszystkie potrzebne kontrakty domenowe (`AuthUser`, `AuthResponse`, `RegisterRequest`, `LoginRequest`, `HealthResponse`, `ReadinessResponse`) oraz stałe (`AUTH_PASSWORD_MIN_LENGTH = 8`, `AUTH_PASSWORD_MAX_LENGTH = 128`, `AUTH_EMAIL_MAX_LENGTH = 254`, `AUTH_REFRESH_TOKEN_MAX_LENGTH = 2048`). Brakuje natomiast współdzielonego interfejsu dla błędu NestJS — obecnie istnieje wyłącznie klasa `ApiErrorResponseDto` w `apps/api/src/common/dto/api-error-response.dto.ts`.
- **Decyzja:**
  - Dodajemy plik `packages/shared/src/api-error.ts` z interfejsem:
    ```ts
    export interface ApiErrorResponse {
      statusCode: number;
      message: string | string[];
      error?: string;
    }
    ```
    i re-eksportujemy go w `packages/shared/src/index.ts` (`export * from './api-error.js'`).
  - W `apps/web` klasa `ApiError` wykorzystuje `ApiErrorResponse` oraz opcjonalne pole `data?: unknown` (istotne dla `GET /api/health/ready`, które przy `503` zwraca `ReadinessResponse`, a nie standardowy obiekt `{ statusCode, message, error }`).
  - `apps/web` importuje stałe `AUTH_PASSWORD_MIN_LENGTH`, `AUTH_PASSWORD_MAX_LENGTH` i `AUTH_EMAIL_MAX_LENGTH` bezpośrednio z `@alert-cenowy/shared` — zero ręcznej duplikacji.
  - `AUTH_REFRESH_TOKEN_MAX_LENGTH` **nie jest** używane w `apps/web` (frontend nigdy nie odczytuje ciasteczka `HttpOnly`).
  - **Nie** dodajemy Zod ani `class-validator` do `packages/shared` w tym etapie — wystarczą proste, czyste funkcje walidacyjne w `apps/web/src/features/auth/validation.ts` oparte na współdzielonych stałych (prostsze do nauki, zero dodatkowych zależności). Walidacja formatu e-mail używa prostego wzorca bez ryzyka ReDoS (`/^[^\s@]+@[^\s@]+\.[^\s@]+$/`), a źródłem prawdy pozostaje `@IsEmail()` po stronie backendu.
- **Alternatywy:**
  1. *Ręczna definicja `ApiErrorResponse` wyłącznie w `apps/web`:* odrzucona — ryzyko cichego rozjazdu kontraktu między BE i FE.
  2. *Współdzielone schematy Zod w `packages/shared`:* odrzucone na ten moment — backend używa `class-validator` + `@nestjs/swagger`; wprowadzanie drugiej biblioteki walidacyjnej to nadmiarowa złożoność na Etapie 4.6.
- **Uzasadnienie i wpływ:** Spójne źródło prawdy w `@alert-cenowy/shared` bez narzutu zależności.

---

### ADR-5: ESLint 9, Prettier, TypeScript, `npm audit`, `playwright.config.ts` i `npm run guardrails`

- **Decyzja — dokładny projekt zmian konfiguracyjnych:**

  1. **`eslint.config.mjs`** (ESLint 9 flat config):
     - Nowe devDependencies w root (hoisted) lub w `apps/web` (dostępne w root): `eslint-plugin-react-hooks` oraz `eslint-plugin-react-refresh` (należy dobrać wersje kompatybilne z ESLint 9 i przechodzące `npm audit`).
     - Zachowujemy bez zmian blok dla `apps/api/src/**/*.ts` i `packages/shared/src/**/*.ts`.
     - Dodajemy blok type-checked dla `apps/web/src/**/*.{ts,tsx}`:
       - `extends: [...tseslint.configs.recommendedTypeChecked]`
       - `plugins: { 'react-hooks': reactHooks, 'react-refresh': reactRefresh }`
       - `languageOptions`: `globals: { ...globals.browser }`, `parserOptions: { project: ['./apps/web/tsconfig.app.json'], tsconfigRootDir: import.meta.dirname }`
       - reguły: `...reactHooks.configs.recommended.rules`, `'react-refresh/only-export-components': ['warn', { allowConstantExport: true }]`, `'@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }]`, `'@typescript-eslint/no-floating-promises': 'error'`.
       - reguła `@typescript-eslint/no-misused-promises` pozostaje **włączona** (handler `onSubmit` / `onClick` przekazuje synchronicznego wrappera z `void handleAsync()`).
     - Dodajemy blok dla plików konfiguracyjnych Vite/Vitest (`apps/web/vite.config.ts`, `apps/web/vitest.config.ts`): `tseslint.configs.recommended` + `globals.node`.
     - Rozszerzamy blok wyłączający `@typescript-eslint/unbound-method` o `**/*.test.ts`, `**/*.test.tsx`, `**/*.spec.tsx` (obok istniejących `**/*.spec.ts`, `**/*.e2e-spec.ts`).

  2. **Root `package.json`**:
     - `"build:web": "npm --workspace=@alert-cenowy/web run build"`
     - `"build": "npm run build:shared && npm run build:api && npm run build:web"`
     - `"dev:web": "npm run build:shared && npm --workspace=@alert-cenowy/web run dev"`
     - `"test:web": "npm run build:shared && npm --workspace=@alert-cenowy/web test"`
     - `"test:unit": "npm run test:shared && npm run test:api && npm run test:web"`
     - `"format": "prettier --write \"apps/**/*.{ts,tsx,js,jsx,css,html,json}\" \"packages/**/*.{ts,js,json}\" \"e2e/**/*.{ts,js}\" \"playwright.config.ts\""`
     - `"format:check": "prettier --check \"apps/**/*.{ts,tsx,js,jsx,css,html,json}\" \"packages/**/*.{ts,js,json}\" \"e2e/**/*.{ts,js}\" \"playwright.config.ts\""`
     - `"test:e2e:pw"`, `"test:e2e"`, `"audit"` i `"guardrails"` pozostają niezmienione w strukturze — automatycznie obejmują `@alert-cenowy/web` (`.prettierignore` już ignoruje `dist/`, `node_modules/`, `coverage/`).

  3. **TypeScript w `apps/web/`**:
     - `tsconfig.json` — plik referencyjny (`files: []`, `references` do `tsconfig.app.json` i `tsconfig.node.json`).
     - `tsconfig.app.json` — rozszerza `../../tsconfig.base.json`, `lib: ["ES2022", "DOM", "DOM.Iterable"]`, `jsx: "react-jsx"`, `module: "ESNext"`, `moduleResolution: "bundler"`, `isolatedModules: true`, `verbatimModuleSyntax: true`, `noEmit: true`, obejmuje `src/**/*`.
     - `tsconfig.node.json` — rozszerza `../../tsconfig.base.json`, `module: "ESNext"`, `moduleResolution: "bundler"`, `types: ["node"]`, `noEmit: true`, obejmuje `vite.config.ts` i `vitest.config.ts`.
     - Skrypt `build` w `apps/web/package.json`: `"tsc -p tsconfig.app.json --noEmit && tsc -p tsconfig.node.json --noEmit && vite build"` (Vite sam nie weryfikuje typów!).
     - Skrypt `test` w `apps/web/package.json`: `"vitest run"`.

  4. **`playwright.config.ts`**:
     - Stałe portów:
       - `API_PORT = 3100`, `API_BASE_URL = process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:3100'`
       - `WEB_PORT = 4173`, `WEB_BASE_URL = process.env.PLAYWRIGHT_WEB_BASE_URL || 'http://127.0.0.1:4173'`
     - `use.baseURL` pozostaje `API_BASE_URL` (zero zmian w `e2e/health.spec.ts`, `e2e/auth.spec.ts`, `e2e/swagger.spec.ts`).
     - `webServer` zamieniamy na tablicę 2 serwerów:
       1. `@alert-cenowy/api`: `PORT=${API_PORT} node apps/api/dist/main.js`, `url: ${API_BASE_URL}/api/health`, `reuseExistingServer: !process.env.CI` (dotychczasowe `env` bez zmian).
       2. `@alert-cenowy/web`: `npm --workspace=@alert-cenowy/web run preview -- --host 127.0.0.1 --port ${WEB_PORT} --strictPort`, `url: WEB_BASE_URL`, `reuseExistingServer: !process.env.CI`, `timeout: 30_000`, `env: { ...process.env, VITE_API_PROXY_TARGET: API_BASE_URL }`.
     - Nowy plik `e2e/web.spec.ts` ustawia lokalnie `test.use({ baseURL: process.env.PLAYWRIGHT_WEB_BASE_URL || 'http://127.0.0.1:4173' })`.
     - Dedykowany port `4173` zapobiega kolizji `reuseExistingServer` z ewentualnie uruchomionym `npm run dev:web` na `5173` (analogicznie jak `3100` vs `3000` dla API).

  5. **`npm audit`:**
     - `npm audit --audit-level=high && npm audit --omit=dev --audit-level=moderate` przeskanuje całe monorepo wraz z nowymi zależnościami `apps/web`. W trakcie instalacji należy wybrać aktualne, załatane wersje pakietów.

- **Alternatywy:**
  1. *Zmiana `use.baseURL` w `playwright.config.ts` na port web `4173` (i proxy `/api/docs`):* odrzucone — niepotrzebnie wiąże istniejące testy Swagger UI i API z serwerem `vite preview`.
  2. *Wyłączenie type-checked ESLint dla `apps/web`:* odrzucone — obniżałoby jakość względem `apps/api` i `packages/shared` (zwłaszcza w kontekście `@typescript-eslint/no-floating-promises`).
- **Uzasadnienie i wpływ:** Pełna spójność reguł jakości w całym monorepo bez naruszania działających testów API i Swagger.

---

### ADR-6: Minimalne zmiany w `apps/api`

- **Decyzja:** **Zero zmian w logice biznesowej, endpointach, ciasteczkach, CORS ani konfiguracji Swaggera w `apps/api`.**
- **Jedyna dopuszczalna drobna zmiana (opcjonalna, czysto kompilacyjna):**
  - `apps/api/src/common/dto/api-error-response.dto.ts`: dopisanie `implements ApiErrorResponse` (import `type { ApiErrorResponse } from '@alert-cenowy/shared'`), analogicznie do istniejących `LoginDto implements LoginRequest` i `RegisterDto implements RegisterRequest`.
- **Alternatywy:** Brak zmian nawet w `ApiErrorResponseDto` — możliwe, ale tracimy kompilacyjną gwarancję, że DTO błędu backendu nie rozjedzie się z typem używanym w `apps/web`.
- **Uzasadnienie i wpływ:** Zero ryzyka regresji po stronie backendu; pełne dopasowanie do konwencji projektu.

---

## 3. Struktura katalogów `apps/web/`

Układ jest celowo prosty, czytelny i gotowy na dodanie kolejnego modułu domenowego (`src/features/watchers/` w Etapie 5) bez przebudowy architektury:

```text
apps/web/
├── index.html                           # <html lang="pl">, tytuł "Alert Cenowy"
├── package.json                         # @alert-cenowy/web (scripts: dev, build, preview, test)
├── tsconfig.json                        # solution config (references)
├── tsconfig.app.json                    # strict, ES2022 + DOM, react-jsx, bundler
├── tsconfig.node.json                   # vite.config.ts, vitest.config.ts
├── vite.config.ts                       # react(), tailwindcss(), server.proxy & preview.proxy
├── vitest.config.ts                     # jsdom, setupFiles, css: false
└── src/
    ├── main.tsx                         # StrictMode, QueryClientProvider, AuthProvider, RouterProvider / BrowserRouter
    ├── index.css                        # @import "tailwindcss"; bazowe style fokus/font
    ├── vite-env.d.ts                    # /// <reference types="vite/client" />
    ├── app/
    │   ├── queryClient.ts               # fabryka/instancja QueryClient + queryKeys + polityka retry
    │   └── AppRouter.tsx                # definicja tras: /login, /register, /, *
    ├── lib/
    │   ├── api/
    │   │   ├── apiError.ts              # klasa ApiError + parser ApiErrorResponse + mapowanie komunikatów PL
    │   │   ├── apiClient.ts             # createApiClient + single-flight refresh + sessionEpoch + apiClient
    │   │   └── apiClient.test.ts        # testy jednostkowe Vitest
    │   └── format.ts                    # formatowanie daty (Intl.DateTimeFormat 'pl-PL') i uptimeSeconds
    ├── components/
    │   ├── ui/                          # drobne współdzielone prymitywy (Button, Input, Alert, Card, Spinner)
    │   └── AppLayout.tsx                # responsywny nagłówek z nazwą aplikacji i przyciskiem "Wyloguj"
    ├── i18n/
    │   ├── locales/pl.json              # polski słownik UI
    │   ├── index.ts                     # synchroniczna inicjalizacja i18next
    │   ├── i18next.d.ts                 # typowanie kluczy t('...')
    │   └── i18n.test.ts
    ├── features/
    │   ├── auth/
    │   │   ├── authContext.ts           # createContext i typy AuthContextValue
    │   │   ├── useAuth.ts               # hook dostępu do kontekstu sesji
    │   │   ├── AuthProvider.tsx         # RAM-only user/accessToken, bootstrap, login, register, logout
    │   │   ├── AuthProvider.test.tsx
    │   │   ├── authApi.ts               # cienkie funkcje na apiClient (/auth/login, /register, /logout, /me)
    │   │   ├── validation.ts            # walidatory formularzy (stałe z @alert-cenowy/shared, i18n.t)
    │   │   ├── useLoginForm.ts          # TanStack Form + useMutation dla /login
    │   │   ├── useRegisterForm.ts       # TanStack Form + useMutation dla /register
    │   │   ├── routeGuards.tsx          # ProtectedRoute, GuestOnlyRoute, SessionLoadingScreen
    │   │   ├── routeGuards.test.tsx
    │   │   ├── LoginPage.tsx            # cienki widok /login
    │   │   ├── LoginPage.test.tsx
    │   │   ├── RegisterPage.tsx         # cienki widok /register
    │   │   └── RegisterPage.test.tsx
    │   ├── health/
    │   │   ├── healthApi.ts             # getHealth(), getReadiness() (poprawna obsługa 503 ReadinessResponse)
    │   │   ├── HealthStatusCard.tsx     # karta statusu: checking / ok / degraded (503) / offline + "Odśwież status"
    │   │   └── HealthStatusCard.test.tsx
    │   └── dashboard/
    │       ├── DashboardPage.tsx        # / (profil z GET /api/auth/me + HealthStatusCard + WatchersPlaceholder)
    │       ├── DashboardPage.test.tsx
    │       └── WatchersPlaceholder.tsx  # sekcja "Twoje alerty / Watchers — wkrótce (Etap 5)"
    ├── pages/
    │   └── NotFoundPage.tsx             # * (404 z linkiem powrotnym zależnym od stanu sesji)
    └── test/
        ├── setup.ts                     # @testing-library/jest-dom/vitest
        └── renderWithProviders.tsx      # helper do testów RTL z QueryClient + MemoryRouter + mock AuthContext
```

---

## 4. Routing, `AuthContext` i `QueryClient`

### 4.1 Routing (`AppRouter.tsx`)

| Ścieżka | Guard | Ekran | Zachowanie |
| --- | --- | --- | --- |
| `/login` | `GuestOnlyRoute` | `LoginPage` | `initializing` -> ekran ładowania (`role="status"`); `authenticated` -> `<Navigate to="/" replace />`; `unauthenticated` -> formularz |
| `/register` | `GuestOnlyRoute` | `RegisterPage` | jak wyżej |
| `/` | `ProtectedRoute` | `DashboardPage` | `initializing` -> ekran ładowania (`role="status"`); `unauthenticated` -> `<Navigate to="/login" replace />`; `authenticated` -> Dashboard |
| `*` | brak | `NotFoundPage` | strona 404 po polsku z linkiem na `/` (zalogowany) lub `/login` (gość) |

### 4.2 Rekomendowane odpowiedzi na otwarte pytania z `proposal.md` *(domyślne wybory do akceptacji użytkownika)*

1. **Trasa fallback (`*`):** *(domyślnie)* dedykowana strona `404` po polsku (`NotFoundPage`) z linkiem powrotnym do `/` lub `/login` — czytelniejsze dla użytkownika niż ciche przekierowanie.
2. **Powrót na żądaną stronę po logowaniu:** *(domyślnie)* w MVP po zalogowaniu zawsze kierujemy na `/` (`replace`). Zapamiętywanie `location.state.from` dodamy dopiero w Etapie 5, gdy pojawią się wielopoziomowe trasy (np. `/watchers/:id`).
3. **Cykliczne odświeżanie statusu API/DB:** *(domyślnie)* pobieranie przy wejściu na `/` oraz po kliknięciu przycisku „Odśwież status” (bez `refetchInterval` w tle — oszczędza zbędny ruch i ułatwia deterministyczne testy E2E).

### 4.3 `AuthContext` i `QueryClient`

- **Stany sesji:** `'initializing' | 'authenticated' | 'unauthenticated'`.
- **Przechowywanie:** wyłącznie React state + `useRef` dla bieżącego `accessToken` (odczytywanego synchronicznie przez `authBridge.getAccessToken()`, żeby uniknąć problemu *stale closure*). Zero dostępu do `localStorage`, `sessionStorage` czy `document.cookie`.
- **Klucze TanStack Query (`app/queryClient.ts`):**
  ```ts
  export const queryKeys = {
    auth: {
      me: ['auth', 'me'] as const,
    },
    health: {
      live: ['health', 'live'] as const,
      ready: ['health', 'ready'] as const,
    },
  };
  ```
- **Polityka `retry`:**
  - domyślnie `retry: false` (lub maksymalnie 1 próba wyłącznie dla błędów sieciowych `statusCode === 0` / `502`/`504` poza auth i health) — zapobiega opóźnianiu komunikatów błędów `400`, `401`, `409` oraz `503` w testach i UI.
  - dla `queryKeys.health.ready` oraz `queryKeys.health.live`: `retry: false`, `staleTime: 0`.
  - dla `queryKeys.auth.me`: `retry: false`, `staleTime: 30_000` (dane użytkownika z `GET /api/auth/me` po zalogowaniu/bootstrapie odświeżane w tle lub przy ponownym wejściu).
- **Izolacja danych per użytkownik (czyszczenie cache):**
  - przy `logout()`, przy `onSessionExpired()` (nieudany refresh w trakcie pracy) oraz przy zmianie `user.id` w `setSession()` (obrona w głąb): wywołujemy `queryClient.clear()`, usuwając wszelkie prywatne wpisy cache z poprzedniej sesji.
- **Bootstrap:**
  - Przy starcie `AuthProvider` wywołuje `apiClient.refreshSession({ notifyOnFailure: false })`:
    - `200 OK` -> zapis `user` + `accessToken`, stan `'authenticated'`,
    - `401 Unauthorized` -> stan `'unauthenticated'`, **bez** komunikatu błędu,
    - błąd sieci / `5xx` -> stan `'unauthenticated'` + dyskretna flaga `bootstrapWarning` (nie blokuje formularza `/login`, nie wpada w pętlę retry).

---

## 5. Kontrakty API i mapowanie błędów UI

### 5.1 Wykorzystywane endpointy (bez zmian w BE)

| Endpoint | Metoda | Auth | Kontrakt wejścia / wyjścia (`@alert-cenowy/shared`) |
| --- | --- | --- | --- |
| `/api/auth/register` | `POST` | publiczny + sets `HttpOnly` cookie | `RegisterRequest` (`{ email, password }`, bez `confirmPassword`!) -> `201 AuthResponse` |
| `/api/auth/login` | `POST` | publiczny + sets `HttpOnly` cookie | `LoginRequest` -> `200 AuthResponse` |
| `/api/auth/refresh` | `POST` | `HttpOnly` cookie (brak body) | — -> `200 AuthResponse` (rotacja cookie) |
| `/api/auth/logout` | `POST` | `HttpOnly` cookie (brak body) | — -> `204 No Content` (czyszczenie cookie) |
| `/api/auth/me` | `GET` | `Bearer <accessToken>` | — -> `200 AuthUser` |
| `/api/health` | `GET` | publiczny (`skipAuth: true`) | — -> `200 HealthResponse` |
| `/api/health/ready` | `GET` | publiczny (`skipAuth: true`) | — -> `200 ReadinessResponse` lub `503 ReadinessResponse` |

> **Ważny szczegół `GET /api/health/ready` (`503`):** `HealthController.getReadiness()` rzuca `ServiceUnavailableException(readiness)`, więc odpowiedź `503` ma ciało `ReadinessResponse` (`{ status: 'error', service, timestamp, database: 'down' }`), a **nie** `{ statusCode, message, error }`. Funkcja `getReadiness()` w `healthApi.ts` przechwytuje `ApiError` ze statusem `503` i bezpiecznie waliduje `error.data` za pomocą type guarda `isReadinessResponse()`, zwracając ustrukturyzowany stan `'degraded'`.

### 5.2 Mapowanie błędów na komunikaty UI (język polski)

| Kod / sytuacja | Kontekst | Komunikat UI (PL) | Uwagi |
| --- | --- | --- | --- |
| `400 Bad Request` | `/login`, `/register` | Mapowanie znanych błędów walidacji lub ogólny: „Sprawdź poprawność wprowadzonych danych.” + szczegóły w `role="alert"` | Obsługuje zarówno `message: string`, jak i `message: string[]` z `ValidationPipe` |
| `401 Unauthorized` | `/login` | „Nieprawidłowy adres e-mail lub hasło.” | Generyczny komunikat (ochrona przed *user enumeration*); bez refreshu |
| `401 Unauthorized` | bootstrap `/auth/refresh` | *(brak komunikatu błędu)* | Normalny stan niezalogowanego gościa |
| `401 Unauthorized` | chroniony endpoint po nieudanym refreshu | Czyszczenie sesji + przekierowanie na `/login` | Brak pętli; opcjonalna dyskretna informacja na `/login` |
| `409 Conflict` | `/register` | „Konto z podanym adresem e-mail już istnieje.” | Użytkownik zostaje na `/register` |
| `503 Service Unavailable` | karta statusu `/api/health/ready` | „API działa, ale baza danych PostgreSQL jest niedostępna (degraded).” | Nie ujawnia `DATABASE_URL` ani szczegółów sterownika |
| `5xx` (inne) | formularze / Dashboard | „Wystąpił błąd serwera. Spróbuj ponownie za chwilę.” | Bez stack trace'ów |
| Błąd sieci (`statusCode === 0`) / odpowiedź nie-JSON | formularze | „Nie udało się połączyć z serwerem. Sprawdź połączenie i spróbuj ponownie.” | — |
| Błąd sieci / `5xx` | karta statusu `/api/health` | „Brak połączenia z API (offline).” | Pozostała część Dashboardu działa normalnie |

---

## 6. Bezpieczeństwo, dostępność (a11y) i RWD

- **Zero tokenów w persistent storage:** `accessToken` i `user` wyłącznie w RAM; `refreshToken` niedostępny dla JS (`HttpOnly; SameSite=Strict; Path=/api/auth`). Testy E2E sprawdzają `localStorage`, `sessionStorage` i `document.cookie`.
- **Zero sekretów w `apps/web`:** wszystkie zmienne `VITE_*` trafiają do publicznego bundla JS — dopuszczalne są wyłącznie niepoufne adresy (`VITE_API_BASE_URL`, `VITE_API_PROXY_TARGET`).
- **Ochrona przed wyciekiem informacji:** w DOM nigdy nie renderujemy `accessToken`, `passwordHash`, stack trace'ów ani szczegółów połączenia z bazą danych.
- **Normalizacja danych wejściowych:** `email` jest normalizowany (`trim().toLowerCase()`) przy wysyłce; `password` **nie** jest przycinane (`trim()`); na `/register` pole potwierdzenia hasła **nie** jest wysyłane do API (`forbidNonWhitelisted: true` w `ValidationPipe`).
- **Dostępność i język:** `<html lang="pl">`, semantyczny HTML (`<main>`, `<header>`, `<section>`, pojedynczy `<h1>`), jawne `<label htmlFor>`, poprawne `autoComplete` (`email`, `current-password`, `new-password`), `role="alert"` + `aria-invalid` + `aria-describedby`, `role="status"` dla ekranów ładowania, widoczny `focus-visible`, statusy komunikowane tekstem i ikoną (nie samym kolorem).
- **RWD:** układ mobile-first (testowany dla `375x812` oraz `1280x720`) bez poziomego przewijania (`overflow-x`).

---

## 7. Strategia testowania i dowody QA

1. **Testy jednostkowe i komponentowe — Vitest + RTL + `jsdom` (`apps/web/src/**/*.test.{ts,tsx}`):**
   - `apiClient.test.ts`: `credentials: 'include'`, nagłówek `Authorization`, parsowanie błędów NestJS (`string` i `string[]`, błąd sieci, odpowiedź nie-JSON), *single-flight refresh* przy równoległych `401`, optymalizacja już-odświeżonego tokena, wykluczenie `/auth/*`, jednokrotne retry przy ponownym `401`, **race condition `logout` podczas refreshu (`sessionEpoch`)**.
   - `AuthContext.test.tsx`: bootstrap `200` / `401` / `500` / sieć, brak zapisu w `localStorage`/`sessionStorage`, podwójny efekt `StrictMode` (1 żądanie refresh), fail-safe `logout` + `queryClient.clear()`.
   - `routeGuards.test.tsx`: `ProtectedRoute`, `GuestOnlyRoute` (w tym stan `initializing`), `NotFoundPage`.
   - `LoginPage.test.tsx` & `RegisterPage.test.tsx`: limity ze stałych `@alert-cenowy/shared`, brak wymuszania `minLength=8` na `/login`, brak wysyłki `confirmPassword` na `/register`, obsługa `400`/`401`/`409`/błędu sieci, blokada double-submit.
   - `HealthStatusCard.test.tsx` & `DashboardPage.test.tsx`: stany `checking`, `ok`, `degraded (503)`, `offline`, ręczne odświeżenie, dane z `GET /api/auth/me`, izolacja po przełączeniu konta, placeholder Watchers.
2. **Testy E2E — Playwright (`e2e/web.spec.ts`, Chromium):**
   - Uruchamianie przez `npm run test:e2e:pw` (API na `:3100`, Web preview na `:4173` z proxy `/api`).
   - Przepływ: gość na `/` -> przekierowanie na `/login` -> rejestracja na `/register` -> przekierowanie na `/` (widoczny e-mail, status OK/DB up, placeholder Watchers) -> odświeżenie strony (sesja zachowana przez `HttpOnly` cookie, brak tokenów w `localStorage`/`sessionStorage`/`document.cookie`) -> `GuestOnlyRoute` (`/login` -> `/`) -> wylogowanie -> `/` przekierowuje na `/login` -> błędne hasło (`401` generyczny komunikat) -> poprawne logowanie -> nieznana trasa `/nie-istnieje` (`404`).
   - Sprzątanie testowych użytkowników z PostgreSQL w `finally` (analogicznie do `e2e/auth.spec.ts`).
3. **Weryfikacja QA i screenshoty:**
   - Weryfikacja w przeglądarce dla desktop (`1280x720`) i mobile (`375x812`) oraz zapis dowodów w `openspec/changes/add-web-frontend/test-evidence/`.
4. **Bramka jakości:** pełne `npm run guardrails` (`lint` + `format:check` + `audit` + `build` + `test:unit` + `test:e2e`) musi zakończyć się kodem `0`.

---

## 8. Ryzyka i mitigacje

| Ryzyko | Prawdopodobieństwo / Wpływ | Mitigacja |
| --- | --- | --- |
| React 19 `StrictMode` uruchamia podwójny bootstrap -> backendowy *reuse detection* unieważnia sesję w dev | Wysokie / Wysoki | Bootstrap idzie przez ten sam single-flight `apiClient.refreshSession()` (ADR-3) + test w `AuthContext.test.tsx` |
| Wyścig `logout` z opóźnionym `POST /api/auth/refresh` (ponowne zalogowanie po wylogowaniu) | Średnie / Wysoki | Licznik `sessionEpoch` w `apiClient` + ostrożne czyszczenie `refreshPromise` w `finally` (ADR-3) |
| Błąd CJS/ESM przy imporcie `@alert-cenowy/shared` w Vite/Rollup lub `ts-jest` | Wysokie / Średni | Dualny build CJS + ESM z `exports`, rozszerzenia `.js` w `index.ts` i `moduleNameMapper` w `packages/shared` Jest (ADR-1) |
| Ciasteczko `SameSite=Strict` odrzucone przez rozjazd `localhost` vs `127.0.0.1` | Średnie / Wysoki | Współdzielone proxy `/api` w `server.proxy` i `preview.proxy` (same-origin) + stały host w Playwright (`127.0.0.1:4173`) (ADR-2) |
| Kolizja portów `reuseExistingServer` z działającym dev serverem w Playwright | Średnie / Niski | Dedykowany port preview `4173` (jak `3100` dla API); `use.baseURL` pozostaje na `:3100` dla starych testów E2E (ADR-5) |
| Błąd parsowania odpowiedzi `503` na `GET /api/health/ready` (`ReadinessResponse` zamiast `ApiErrorResponse`) | Wysokie / Średni | Zachowanie `data?: unknown` w `ApiError` + type guard `isReadinessResponse()` w `healthApi.ts` |
| Podatności `npm audit` w nowych zależnościach (ESLint plugins / Vite / Vitest / jsdom) | Średnie / Średni | Minimalna liczba zależności, dobór aktualnych wersji i weryfikacja `npm run audit` |
| `tsc` pominięte przez `vite build` (błędy typów przepuszczone do produkcji) | Średnie / Średni | Skrypt `build` jawnie uruchamia `tsc -p tsconfig.app.json --noEmit && tsc -p tsconfig.node.json --noEmit && vite build` |

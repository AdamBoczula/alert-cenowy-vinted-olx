# Tasks: Aplikacja frontendowa `apps/web` (`add-web-frontend`)

Plan implementacji **Etapu 4.6** na podstawie [proposal.md](./proposal.md), [specs/web/spec.md](./specs/web/spec.md) oraz [design.md](./design.md).

> **Uwagi ogólne dla zespołu (granice zmiany i konwencje):**
> - **Zero zmian w logice `apps/api/`:** nie modyfikujemy kontrolerów, serwisów, guardów, ciasteczek (`HttpOnly; SameSite=Strict; Path=/api/auth`), konfiguracji CORS ani Swaggera. Jedyna dopuszczalna zmiana w `apps/api/` to kompilacyjne `implements ApiErrorResponse` w `ApiErrorResponseDto` (`S4`, ADR-6).
> - **Domyślne decyzje UX z `design.md` (do potwierdzenia w bramce akceptacji):** (1) trasa fallback `*` renderuje stronę `404` (`NotFoundPage`) z linkiem na `/` lub `/login`; (2) po zalogowaniu zawsze przekierowujemy na `/` (bez zapamiętywania `location.state.from`); (3) karta statusu pobiera dane przy wejściu na `/` oraz po kliknięciu „Odśwież status” (bez `refetchInterval`).
> - **Bezpieczeństwo sesji:** `accessToken` i `user` wyłącznie w pamięci RAM (`AuthContext` + `useRef`). Bezwzględny zakaz zapisywania tokenów lub `user` w `localStorage`, `sessionStorage` i `document.cookie`.
> - **Język:** interfejs użytkownika (teksty, etykiety, komunikaty błędów, `<html lang="pl">`, tytuł strony) **po polsku**; kod, nazwy plików, identyfikatory i konfiguracja **po angielsku**.
> - **ESLint 9 (`recommendedTypeChecked`):** obowiązuje w `apps/api/src/**/*.ts`, `packages/shared/src/**/*.ts` oraz `apps/web/src/**/*.{ts,tsx}` (brak `any`, obsługa promise'ów `@typescript-eslint/no-floating-promises` i `@typescript-eslint/no-misused-promises`).
> - **Testy jednostkowe i komponentowe (`*.spec.ts`, `*.test.ts`, `*.test.tsx`)** powstają razem z kodem produkcyjnym.
> - **Sekrety:** wszystkie zmienne `VITE_*` trafiają do publicznego bundla JS — dozwolone wyłącznie niepoufne adresy (`VITE_API_BASE_URL`, `VITE_API_PROXY_TARGET`).

---

## 1. Shared (`@alert-cenowy/shared`) i minimalna zgodność BE (`backend-implementer`)

- [x] **S1** (`backend-implementer`) Utworzyć współdzielony kontrakt błędu API `packages/shared/src/api-error.ts` z interfejsem `ApiErrorResponse` (`statusCode: number`, `message: string | string[]`, `error?: string`). Razem z kodem utworzyć test jednostkowy `packages/shared/src/api-error.spec.ts` weryfikujący poprawność kontraktu dla `message` jako `string`, `string[]` oraz opcjonalnego `error`. **Pliki:** `packages/shared/src/api-error.ts`, `packages/shared/src/api-error.spec.ts`. **Weryfikacja:** testy Jest pokrywają oba kształty `message`. *(REQ-WEB-01, REQ-WEB-03, ADR-4)*
- [x] **S2** (`backend-implementer`) Zaktualizować re-eksporty w `packages/shared/src/index.ts` na jawne rozszerzenia `.js` (`export * from './auth.js';`, `export * from './api-error.js';`) wymagane przez natywny ESM, oraz rozszerzyć `packages/shared/src/index.spec.ts` o sprawdzenie eksportu `ApiErrorResponse` z korzenia pakietu (bez naruszania kontraktów `auth`/`health`/`platform`). **Pliki:** `packages/shared/src/index.ts`, `packages/shared/src/index.spec.ts`. **Weryfikacja:** brak relative exportów bez rozszerzenia `.js` w `index.ts`; `index.spec.ts` przechodzi na zielono. *(REQ-WEB-01, ADR-1, ADR-4)*
- [x] **S3** (`backend-implementer`) Skonfigurować dualny build CJS + ESM w `@alert-cenowy/shared` wyłącznie za pomocą `tsc` (bez nowych bundlerów):
  - `packages/shared/tsconfig.build.json`: ustawić `"outDir": "dist/cjs"` (zachować `module: "commonjs"`, `declaration: true`, wykluczenie `src/**/*.spec.ts`),
  - utworzyć `packages/shared/tsconfig.build.esm.json` (extends `./tsconfig.build.json`, `"module": "ES2022"`, `"moduleResolution": "bundler"`, `"outDir": "dist/esm"`, `"declaration": true`),
  - `packages/shared/package.json`: zaktualizować `main` (`./dist/cjs/index.js`), `module` (`./dist/esm/index.js`), `types` (`./dist/cjs/index.d.ts`), `sideEffects: false`, mapę `exports` (`.` z gałęziami `import` i `require` oraz `types` zgodnie z ADR-1), skrypt `build` (czyszczenie `dist/`, kompilacja CJS i ESM, zapis `dist/cjs/package.json` z `{"type":"commonjs"}` oraz `dist/esm/package.json` z `{"type":"module"}`), oraz dodać `moduleNameMapper: { "^(\\.{1,2}/.*)\\.js$": "$1" }` w sekcji `jest` dla `ts-jest`.
  **Pliki:** `packages/shared/tsconfig.build.json`, `packages/shared/tsconfig.build.esm.json`, `packages/shared/package.json`. **Weryfikacja:** brak `"type": "module"` na poziomie korzenia `packages/shared/package.json`; wygenerowane oba katalogi `dist/cjs/` i `dist/esm/` z plikami `.d.ts` i znacznikami `package.json`. *(REQ-WEB-01, ADR-1)*
- [x] **S4** (`backend-implementer`) Dodać kompilacyjne `implements ApiErrorResponse` (import `type { ApiErrorResponse } from '@alert-cenowy/shared'`) w `apps/api/src/common/dto/api-error-response.dto.ts` — **bez** zmian w dekoratorach Swaggera, logice, endpointach, CORS ani ciasteczkach. **Plik:** `apps/api/src/common/dto/api-error-response.dto.ts`. **Weryfikacja:** `ApiErrorResponseDto` pozostaje kompilacyjnie zgodny z kontraktem współdzielonym; brak innych zmian w `apps/api/src/`. *(REQ-WEB-01, ADR-4, ADR-6)*
- [x] **S5** (`backend-implementer`) Zweryfikować pakiet współdzielony i brak regresji API poleceniami: `npm run build:shared && npm run test:shared`, smoke-test ładowania modułu w Node zarówno przez `require('@alert-cenowy/shared')` (CJS), jak i `import('@alert-cenowy/shared')` (ESM) z poziomu monorepo, oraz `npm run build:api && npm run test:api`. **Pliki:** brak (weryfikacja). **Weryfikacja:** oba formaty eksportują stałe i `isPlatform`; 100% testów Jest `shared` i `api` przechodzi na zielono. *(REQ-WEB-01, ADR-1, ADR-6)*

---

## 2. Konfiguracja monorepo i narzędzi (`backend-implementer`)

- [x] **C1** (`backend-implementer`) Zaktualizować root `package.json`:
  - dodać `build:web` (`npm --workspace=@alert-cenowy/web run build`), `dev:web` (`npm run build:shared && npm --workspace=@alert-cenowy/web run dev`), `test:web` (`npm run build:shared && npm --workspace=@alert-cenowy/web test`),
  - rozszerzyć `build` o `&& npm run build:web` oraz `test:unit` o `&& npm run test:web`,
  - rozszerzyć globy `format` i `format:check` z `{ts,js,json}` na `apps/**/*.{ts,tsx,js,jsx,css,html,json}` (pozostawiając `packages/`, `e2e/`, `playwright.config.ts`),
  - zainstalować w root `devDependencies` pluginy ESLint dla React kompatybilne z ESLint 9: `eslint-plugin-react-hooks` oraz `eslint-plugin-react-refresh`.
  **Pliki:** `package.json`, `package-lock.json`. **Weryfikacja:** `npm run audit` przechodzi bez naruszenia progów (`high` / `--omit=dev moderate`); istniejące skrypty `test:e2e`, `test:e2e:pw`, `audit` i `guardrails` pozostają spójne. *(REQ-WEB-01, REQ-WEB-12, ADR-5)*
- [x] **C2** (`backend-implementer`) Rozszerzyć `eslint.config.mjs` (ESLint 9 flat config) zgodnie z ADR-5:
  - zachować bez zmian blok dla `apps/api/src/**/*.ts` i `packages/shared/src/**/*.ts`,
  - dodać blok type-checked dla `apps/web/src/**/*.{ts,tsx}` (`recommendedTypeChecked`, `react-hooks`, `react-refresh`, `globals.browser`, `project: ['./apps/web/tsconfig.app.json']`, `no-unused-vars` z `^_`, `no-floating-promises: 'error'`, aktywne `no-misused-promises`, `'react-refresh/only-export-components': ['warn', { allowConstantExport: true }]`),
  - dodać blok dla `apps/web/vite.config.ts` i `apps/web/vitest.config.ts` (`tseslint.configs.recommended` + `globals.node`),
  - rozszerzyć blok wyłączający `@typescript-eslint/unbound-method` o `**/*.test.ts`, `**/*.test.tsx`, `**/*.spec.tsx`.
  **Plik:** `eslint.config.mjs`. **Weryfikacja:** brak błędów składniowych w konfiguracji ESLint; reguły React i `recommendedTypeChecked` aktywne dla `apps/web/`. *(REQ-WEB-12, ADR-5)*
- [x] **C3** (`backend-implementer`) Zaktualizować `playwright.config.ts` pod dwa równoległe serwery `webServer` (ADR-2, ADR-5):
  - zdefiniować `API_PORT = 3100` (`API_BASE_URL = process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:3100'`) oraz `WEB_PORT = 4173` (`WEB_BASE_URL = process.env.PLAYWRIGHT_WEB_BASE_URL || 'http://127.0.0.1:4173'`),
  - pozostawić domyślny `use.baseURL` na `API_BASE_URL` (zero regresji dla `e2e/health.spec.ts`, `e2e/auth.spec.ts`, `e2e/swagger.spec.ts`),
  - skonfigurować tablicę `webServer`: (1) `@alert-cenowy/api` z dotychczasowymi `env`, (2) `@alert-cenowy/web` uruchamiany przez `npm --workspace=@alert-cenowy/web run preview -- --host 127.0.0.1 --port ${WEB_PORT} --strictPort`, `url: WEB_BASE_URL`, `reuseExistingServer: !process.env.CI`, `timeout: 30_000`, `env: { ...process.env, VITE_API_PROXY_TARGET: API_BASE_URL }`.
  **Plik:** `playwright.config.ts`. **Weryfikacja:** `tsc`/ESLint czysty; brak kolizji portu `4173` z dev serverem `5173`. *(REQ-WEB-12, ADR-2, ADR-5)*
- [x] **C4** (`backend-implementer`) Przeprowadzić szybką kontrolę regresji konfiguracji monorepo po `C1`–`C3` (po wygenerowaniu plików szkieletu `apps/web/` lub wstępnie `npx eslint apps/api packages/shared e2e playwright.config.ts && npm run format:check`). **Pliki:** brak (weryfikacja). **Weryfikacja:** brak błędów ESLint/Prettier dla istniejących modułów i brak nieplanowanych zmian w `apps/api/`. *(REQ-WEB-12, ADR-5, ADR-6)*

---

## 3. Frontend — aplikacja `apps/web` (`frontend-implementer`)

- [x] **F1** (`frontend-implementer`) Zainicjalizować pakiet `apps/web/` (`@alert-cenowy/web`) i zainstalować zależności (React 19, Vite, Tailwind CSS v4, React Router v8, `@tanstack/react-query`, `@alert-cenowy/shared: *`, Vitest, `jsdom`, `@testing-library/react`, `@testing-library/user-event`, `@testing-library/jest-dom`, `@types/react`, `@types/react-dom`, `@vitejs/plugin-react`, `@tailwindcss/vite`, `typescript`):
  - `apps/web/package.json` ze skryptami: `dev`, `build` (`tsc -p tsconfig.app.json --noEmit && tsc -p tsconfig.node.json --noEmit && vite build`), `preview`, `test` (`vitest run`),
  - `apps/web/tsconfig.json` (references), `apps/web/tsconfig.app.json` (extends `../../tsconfig.base.json`, `lib: ["ES2022", "DOM", "DOM.Iterable"]`, `jsx: "react-jsx"`, `module: "ESNext"`, `moduleResolution: "bundler"`, `isolatedModules: true`, `verbatimModuleSyntax: true`, `noEmit: true`), `apps/web/tsconfig.node.json` (`types: ["node"]`, `vite.config.ts`, `vitest.config.ts`),
  - `apps/web/vite.config.ts` z `react()`, `tailwindcss()` oraz współdzielonym obiektem `apiProxy` (`target: process.env.VITE_API_PROXY_TARGET ?? 'http://127.0.0.1:3000'`, `changeOrigin: false`) przypisanym **jawnie** do `server.proxy` i `preview.proxy`,
  - `apps/web/vitest.config.ts` (`environment: 'jsdom'`, `setupFiles: ['./src/test/setup.ts']`, `css: false`, `globals: true`),
  - `apps/web/index.html` (`<html lang="pl">`, tytuł `Alert Cenowy`), `apps/web/src/index.css` (`@import "tailwindcss";` + bazowe style fokusu/fontu), `apps/web/src/vite-env.d.ts`,
  - `apps/web/src/test/setup.ts` (`@testing-library/jest-dom/vitest`) oraz `apps/web/src/test/renderWithProviders.tsx` (helper RTL z `QueryClientProvider` + `MemoryRouter` + mockiem `AuthContext`).
  **Pliki:** `apps/web/package.json`, `apps/web/tsconfig*.json`, `apps/web/vite.config.ts`, `apps/web/vitest.config.ts`, `apps/web/index.html`, `apps/web/src/index.css`, `apps/web/src/vite-env.d.ts`, `apps/web/src/test/*`, `package-lock.json`. **Weryfikacja:** `npm run audit` przechodzi bez naruszenia progów; Vite i Vitest rozpoznają alias workspace `@alert-cenowy/shared` (ESM). *(REQ-WEB-01, REQ-WEB-11, REQ-WEB-12, ADR-1, ADR-2, ADR-5)*
- [x] **F2** (`frontend-implementer`) Utworzyć helpery formatowania i obsługę błędów API:
  - `apps/web/src/lib/format.ts` (`Intl.DateTimeFormat('pl-PL', ...)` dla dat i formatowanie `uptimeSeconds`) wraz z testem `apps/web/src/lib/format.test.ts`,
  - `apps/web/src/lib/api/apiError.ts` z klasą `ApiError` opartą o `ApiErrorResponse` z `@alert-cenowy/shared` (pola `statusCode`, `messages: string[]`, `error?`, `isNetworkError`, `data?: unknown` pod `503 ReadinessResponse`), klasą `SessionStaleError`, parserem odpowiedzi JSON/nie-JSON i mapowaniem błędów na bezpieczne komunikaty po polsku (tabela z sekcji 5.2 `design.md`, brak stack trace'ów).
  **Pliki:** `apps/web/src/lib/format.ts`, `apps/web/src/lib/format.test.ts`, `apps/web/src/lib/api/apiError.ts`. **Weryfikacja:** `ApiError` bezpiecznie parsuje zarówno `message: string`, `message: string[]`, surowy payload `503 ReadinessResponse`, jak i odpowiedzi nie-JSON. *(REQ-WEB-03, REQ-WEB-08, REQ-WEB-09, ADR-4)*
- [x] **F3** (`frontend-implementer`) Zaimplementować klienta HTTP `apps/web/src/lib/api/apiClient.ts` (fabryka `createApiClient` + domyślna instancja `apiClient`, domyślny `VITE_API_BASE_URL = ''`) zgodnie z ADR-3:
  - każde żądanie ustawia `credentials: 'include'` i `Accept: 'application/json'`; dla żądań chronionych (bez `skipAuth: true`) dołącza `Authorization: Bearer <accessToken>`,
  - funkcja `isAuthEndpoint(path)` wyklucza `/auth/login`, `/auth/register`, `/auth/refresh` i `/auth/logout` z automatycznego odświeżania (również z prefiksem `/api`, query stringiem i hashem),
  - mechanizm **single-flight refresh** (`refreshPromise`), optymalizacja nieaktualnego tokena (`latestToken !== requestToken`), jednokrotne retry (`hasRetried: true`),
  - licznik epoki sesji `sessionEpoch` (`advanceSessionEpoch()`), bezpieczne czyszczenie `refreshPromise` w `finally` (`if (refreshPromise === currentPromise)`), brak wywołania `onSessionRefreshed` dla nieaktualnej epoki (`SessionStaleError`),
  - metoda `refreshSession({ notifyOnFailure })` współdzielona z bootstrapem w `AuthContext`.
  Razem z kodem utworzyć testy jednostkowe `apps/web/src/lib/api/apiClient.test.ts` pokrywające: `credentials: 'include'`, nagłówek `Authorization`, błędy NestJS (`string` / `string[]` / nie-JSON / sieć), równoległe `401` → dokładnie 1 `POST /api/auth/refresh`, optymalizację już-odświeżonego tokena, wykluczenie wszystkich 4 endpointów `/auth/*`, ponowne `401` po retry (brak pętli), nieudany refresh → `onSessionExpired`, oraz wyścig `advanceSessionEpoch()` (`logout`) podczas trwającego refreshu. **Pliki:** `apps/web/src/lib/api/apiClient.ts`, `apps/web/src/lib/api/apiClient.test.ts`. **Weryfikacja:** 100% testów `apiClient.test.ts` przechodzi na zielono. *(REQ-WEB-03, ADR-2, ADR-3, ADR-4)*
- [x] **F4** (`frontend-implementer`) Utworzyć konfigurację TanStack Query oraz cienkie klienty domenowe API:
  - `apps/web/src/app/queryClient.ts`: fabryka `createQueryClient()` + instancja `queryClient` + `queryKeys` (`auth.me`, `health.live`, `health.ready`), polityka `retry: false` (brak opóźniania błędów `400`/`401`/`409`/`503`), `staleTime: 30_000` dla `auth.me` i `0` dla `health.*`,
  - `apps/web/src/features/auth/authApi.ts`: funkcje `registerUser`, `loginUser`, `refreshAuth`, `logoutUser`, `getCurrentUser` na bazie `apiClient` i typów z `@alert-cenowy/shared`,
  - `apps/web/src/features/health/healthApi.ts`: `getHealth()` (`skipAuth: true`) oraz `getReadiness()` (`skipAuth: true`) obsługujące zarówno `200`, jak i `503` z bezpiecznym type guardem `isReadinessResponse(data)` (bez traktowania `503` jako nieobsłużonego błędu).
  **Pliki:** `apps/web/src/app/queryClient.ts`, `apps/web/src/features/auth/authApi.ts`, `apps/web/src/features/health/healthApi.ts`. **Weryfikacja:** brak duplikacji typów domenowych; `getReadiness()` poprawnie mapuje `503 ReadinessResponse` na stan `'degraded'`. *(REQ-WEB-01, REQ-WEB-08, REQ-WEB-09, ADR-4)*
- [x] **F5** (`frontend-implementer`) Utworzyć walidatory formularzy auth `apps/web/src/features/auth/validation.ts` oparte wyłącznie na stałych `AUTH_EMAIL_MAX_LENGTH`, `AUTH_PASSWORD_MIN_LENGTH`, `AUTH_PASSWORD_MAX_LENGTH` z `@alert-cenowy/shared`:
  - `normalizeEmail(value)`: `trim().toLowerCase()`,
  - `validateLoginForm`: wymagany e-mail (format `/^[^\s@]+@[^\s@]+\.[^\s@]+$/`, max `AUTH_EMAIL_MAX_LENGTH`), hasło niepuste i `<= AUTH_PASSWORD_MAX_LENGTH` (**bez** wymuszania minimum `8` znaków i bez `trim()`),
  - `validateRegisterForm`: e-mail jak wyżej, hasło `8..128` znaków (bez `trim()`), `confirmPassword === password`.
  Razem z kodem utworzyć testy jednostkowe `apps/web/src/features/auth/validation.test.ts` (stałe graniczne `8`, `128`, `254`, akceptacja krótkiego niepustego hasła w logowaniu, zachowanie spacji w haśle). **Pliki:** `apps/web/src/features/auth/validation.ts`, `apps/web/src/features/auth/validation.test.ts`. **Weryfikacja:** zero ręcznych liczb magicznych; wszystkie przypadki brzegowe przechodzą w Vitest. *(REQ-WEB-01, REQ-WEB-05, REQ-WEB-06, ADR-4)*
- [x] **F6** (`frontend-implementer`) Zaimplementować `apps/web/src/features/auth/AuthContext.tsx` (przechowywanie `user` i `accessToken` wyłącznie w RAM: React state + `useRef` dla synchronicznego `getAccessToken()`):
  - stany `'initializing' | 'authenticated' | 'unauthenticated'`, flaga `bootstrapWarning`,
  - rejestracja `AuthSessionBridge` w `apiClient` (`onSessionRefreshed` aktualizuje stan i czyści cache przy zmianie `user.id`; `onSessionExpired` czyści sesję i `queryClient.clear()`),
  - cichy bootstrap przy starcie przez `apiClient.refreshSession({ notifyOnFailure: false })` (`200` → `authenticated`, `401` → `unauthenticated` bez błędu, sieć/`5xx` → `unauthenticated` + `bootstrapWarning`),
  - metody `login(payload)`, `register(payload)` (obie wywołują `advanceSessionEpoch()` i czyszczą cache przy zmianie `user.id`) oraz fail-safe `logout()` (`advanceSessionEpoch()`, `POST /api/auth/logout`, czyszczenie sesji i `queryClient.clear()` w `finally` nawet przy błędzie sieci/`5xx`).
  Razem z kodem utworzyć testy `apps/web/src/features/auth/AuthContext.test.tsx` (bootstrap `200`/`401`/`500`/sieć, podwójny mount w `<StrictMode>` → dokładnie 1 `POST /api/auth/refresh`, brak zapisu w `localStorage`/`sessionStorage`/`document.cookie`, fail-safe `logout` + `queryClient.clear()`, zmiana `user.id`). **Pliki:** `apps/web/src/features/auth/AuthContext.tsx`, `apps/web/src/features/auth/AuthContext.test.tsx`. **Weryfikacja:** 100% testów przechodzi na zielono; brak dostępu do `localStorage`/`sessionStorage`/`document.cookie` w kodzie. *(REQ-WEB-02, REQ-WEB-07, REQ-WEB-08, ADR-3)*
- [x] **F7** (`frontend-implementer`) Utworzyć lekkie, dostępne prymitywy UI oraz główny layout aplikacji (polskie teksty, responsywny Tailwind CSS v4 mobile-first):
  - `apps/web/src/components/ui/Button.tsx` (obsługa `isLoading`/`disabled`, widoczny `focus-visible`),
  - `apps/web/src/components/ui/Input.tsx` (jawny `<label htmlFor>`, `aria-invalid`, `aria-describedby` powiązane z komunikatem błędu),
  - `apps/web/src/components/ui/Alert.tsx` (`role="alert"` / `role="status"` zależnie od wariantu),
  - `apps/web/src/components/ui/Card.tsx` oraz `apps/web/src/components/ui/Spinner.tsx`,
  - `apps/web/src/components/ui/index.ts`,
  - `apps/web/src/components/AppLayout.tsx` (semantyczne `<header>` i `<main>`, nazwa „Alert Cenowy”, przycisk „Wyloguj” blokowany na czas operacji wylogowania, brak poziomego scrolla na `375px`).
  **Pliki:** `apps/web/src/components/ui/*.tsx`, `apps/web/src/components/ui/index.ts`, `apps/web/src/components/AppLayout.tsx`. **Weryfikacja:** semantyczny HTML, kontrasty i `focus-visible`; brak eksportów łamiących `react-refresh/only-export-components`. *(REQ-WEB-07, REQ-WEB-11)*
- [x] **F8** (`frontend-implementer`) Utworzyć guardy tras oraz stronę 404:
  - `apps/web/src/features/auth/routeGuards.tsx`: `SessionLoadingScreen` (`role="status"`, tekst po polsku), `ProtectedRoute` (`initializing` → loading, `unauthenticated` → `<Navigate to="/login" replace />`, `authenticated` → `children`/`Outlet`), `GuestOnlyRoute` (`initializing` → loading, `authenticated` → `<Navigate to="/" replace />`, `unauthenticated` → `children`/`Outlet`),
  - `apps/web/src/pages/NotFoundPage.tsx` (ekran `404` po polsku z jednym `<h1>` i linkiem powrotnym na `/` dla zalogowanego lub `/login` dla gościa).
  Razem z kodem utworzyć `apps/web/src/features/auth/routeGuards.test.tsx` (wszystkie stany `ProtectedRoute`, `GuestOnlyRoute` oraz link powrotny `NotFoundPage`). **Pliki:** `apps/web/src/features/auth/routeGuards.tsx`, `apps/web/src/features/auth/routeGuards.test.tsx`, `apps/web/src/pages/NotFoundPage.tsx`. **Weryfikacja:** brak migania docelowych ekranów podczas bootstrapu; testy `routeGuards.test.tsx` zielone. *(REQ-WEB-02, REQ-WEB-04, REQ-WEB-11)*
- [x] **F9** (`frontend-implementer`) Zaimplementować ekran logowania `apps/web/src/features/auth/LoginPage.tsx` (`/login`):
  - pola e-mail (`type="email"`, `name="email"`, `autoComplete="email"`) i hasło (`type="password"`, `name="password"`, `autoComplete="current-password"`), pojedynczy `<h1>`,
  - synchroniczny wrapper `onSubmit` wywołujący `void handleSubmit()` (zgodnie z `@typescript-eslint/no-misused-promises`), walidacja z `validateLoginForm`, normalizacja `email` przy wysyłce (hasło bez `trim()`),
  - blokada przycisku podczas trwającego żądania, dyskretny komunikat dla `bootstrapWarning`, link do `/register`,
  - mapowanie błędów: `401` → identyczny generyczny komunikat „Nieprawidłowy adres e-mail lub hasło.” (`role="alert"`, bez ujawniania istnienia konta), `400` → komunikaty walidacji z API, sieć/`5xx` → bezpieczny komunikat ogólny.
  Razem z kodem utworzyć `apps/web/src/features/auth/LoginPage.test.tsx` (poprawne logowanie z normalizacją e-maila, akceptacja krótkiego niepustego hasła, błędy walidacji po stronie klienta, `401`, `400` z tablicą `message[]`, błąd sieci, blokada double-submit, link do `/register`). **Pliki:** `apps/web/src/features/auth/LoginPage.tsx`, `apps/web/src/features/auth/LoginPage.test.tsx`. **Weryfikacja:** wszystkie testy `LoginPage.test.tsx` przechodzą; brak `minLength=8` na `/login`. *(REQ-WEB-06, REQ-WEB-11, REQ-WEB-12)*
- [x] **F10** (`frontend-implementer`) Zaimplementować ekran rejestracji `apps/web/src/features/auth/RegisterPage.tsx` (`/register`):
  - pola e-mail (`autoComplete="email"`), hasło (`autoComplete="new-password"`), potwierdzenie hasła (`autoComplete="new-password"`), pojedynczy `<h1>`,
  - walidacja z `validateRegisterForm`, wysyłka wyłącznie kontraktu `RegisterRequest` (`{ email, password }` — **bez** `confirmPassword`, zgodnie z `forbidNonWhitelisted: true` w backendzie),
  - blokada double-submit, przekierowanie na `/` po `201 Created`, link do `/login`,
  - obsługa błędów: `400` (w tym tablica `message[]`), `409 Conflict` (konto już istnieje), błąd sieci/`5xx` (`role="alert"`).
  Razem z kodem utworzyć `apps/web/src/features/auth/RegisterPage.test.tsx` (poprawna rejestracja bez `confirmPassword` w payloadzie, walidacja `8..128` / różne hasła / zły e-mail, `409`, `400`, błąd sieci, blokada double-submit, link do `/login`). **Pliki:** `apps/web/src/features/auth/RegisterPage.tsx`, `apps/web/src/features/auth/RegisterPage.test.tsx`. **Weryfikacja:** payload żądania nie zawiera `confirmPassword`; wszystkie testy `RegisterPage.test.tsx` przechodzą. *(REQ-WEB-05, REQ-WEB-11, REQ-WEB-12)*
- [x] **F11** (`frontend-implementer`) Zaimplementować kartę statusu API i bazy danych `apps/web/src/features/health/HealthStatusCard.tsx`:
  - równoległe zapytania TanStack Query pod `queryKeys.health.live` i `queryKeys.health.ready`,
  - czytelne 4 stany komunikowane kolorem **oraz** tekstem/ikoną: `checking` (ładowanie), `ok` (`health: 200 ok` + `ready: 200 up`, wyświetla `uptimeSeconds` i sformatowany `timestamp`), `degraded` (`health: 200 ok` + `ready: 503 down` — wyraźnie rozróżnia działające API od niedostępnej bazy danych), `offline` (`health` błąd sieci/`5xx`),
  - przycisk „Odśwież status” wyzwalający ponowne pobranie obu endpointów; zero wycieku `DATABASE_URL` ani stack trace'ów.
  Razem z kodem utworzyć `apps/web/src/features/health/HealthStatusCard.test.tsx` (wszystkie 4 stany oraz przejście `degraded` → `ok` po kliknięciu „Odśwież status”). **Pliki:** `apps/web/src/features/health/HealthStatusCard.tsx`, `apps/web/src/features/health/HealthStatusCard.test.tsx`. **Weryfikacja:** testy pokrywają `checking`, `ok`, `degraded (503)`, `offline` i ręczne odświeżenie. *(REQ-WEB-09, REQ-WEB-11, REQ-WEB-12)*
- [x] **F12** (`frontend-implementer`) Zaimplementować sekcję placeholder oraz chroniony Dashboard:
  - `apps/web/src/features/dashboard/WatchersPlaceholder.tsx` (wyraźna sekcja „Twoje alerty / Watchers — wkrótce”, wzmianka o Etapie 5 i monitorowaniu OLX/Vinted, brak nieaktywnych formularzy CRUD i fałszywych danych ogłoszeń),
  - `apps/web/src/features/dashboard/DashboardPage.tsx` (layout `AppLayout`, pojedynczy `<h1>`, profil użytkownika pobierany przez TanStack Query z `GET /api/auth/me` — `email` i sformatowany `createdAt`, obsługa ładowania/błędu z przyciskiem ponowienia, brak wyświetlania `accessToken`/`passwordHash`, karta `HealthStatusCard`, sekcja `WatchersPlaceholder`).
  Razem z kodem utworzyć `apps/web/src/features/dashboard/DashboardPage.test.tsx` (dane użytkownika z `GET /api/auth/me`, brak `accessToken`/`passwordHash` w DOM, błąd profilu + ponowienie, widoczność `HealthStatusCard` i `WatchersPlaceholder`, działanie przycisku „Wyloguj”, izolacja danych po przełączeniu z Użytkownika A na B). **Pliki:** `apps/web/src/features/dashboard/WatchersPlaceholder.tsx`, `apps/web/src/features/dashboard/DashboardPage.tsx`, `apps/web/src/features/dashboard/DashboardPage.test.tsx`. **Weryfikacja:** wszystkie testy `DashboardPage.test.tsx` przechodzą na zielono. *(REQ-WEB-07, REQ-WEB-08, REQ-WEB-09, REQ-WEB-10, REQ-WEB-11, REQ-WEB-12)*
- [x] **F13** (`frontend-implementer`) Spiąć routing i punkt wejścia aplikacji:
  - `apps/web/src/app/AppRouter.tsx` (trasy `/login` i `/register` w `GuestOnlyRoute`, `/` w `ProtectedRoute`, `*` → `NotFoundPage`),
  - `apps/web/src/main.tsx` (`<StrictMode>` → `<QueryClientProvider client={queryClient}>` → `<AuthProvider>` → `<BrowserRouter>` → `<AppRouter />`).
  **Pliki:** `apps/web/src/app/AppRouter.tsx`, `apps/web/src/main.tsx`. **Weryfikacja:** spójne drzewo providerów; `BrowserRouter` działa jako SPA dla wszystkich 4 wariantów tras. *(REQ-WEB-01, REQ-WEB-02, REQ-WEB-04)*
- [x] **F14** (`frontend-implementer`) Zweryfikować cały frontend lokalnie poleceniem `npm run build:web && npm run test:web && npm run lint && npm run format:check` oraz upewnić się, że w `apps/web/src/` nie ma odwołań do `localStorage`, `sessionStorage` ani `document.cookie` (poza testami). **Pliki:** brak (weryfikacja). **Weryfikacja:** czysta kompilacja `tsc` (`tsconfig.app.json` + `tsconfig.node.json`) + `vite build`, 100% zielonych testów Vitest/RTL, zero błędów ESLint/Prettier. *(REQ-WEB-01, REQ-WEB-02, REQ-WEB-12, ADR-5)*

---

## 4. Testy automatyczne Playwright E2E (`automation-tester`)

- [x] **T1** (`automation-tester`) Utworzyć test Playwright E2E `e2e/web.spec.ts` (Chromium, lokalny `test.use({ baseURL: process.env.PLAYWRIGHT_WEB_BASE_URL || 'http://127.0.0.1:4173' })`, unikalne e-maile `web-e2e-${randomUUID()}@example.local`, nasłuch na `console.error`/`pageerror` i **sprzątanie utworzonych użytkowników w `finally`** w PostgreSQL analogicznie do `e2e/auth.spec.ts`), pokrywający pełny przepływ:
  - wejście gościa na `/` → przekierowanie na `/login` (bez błędu o wygasłej sesji),
  - przejście na `/register` → rejestracja nowego konta → przekierowanie na `/` → widoczny e-mail użytkownika, status API/DB `OK`, placeholder Watchers,
  - weryfikacja bezpieczeństwa magazynów przeglądarki: brak `accessToken`/`refreshToken`/danych sesji w `localStorage`, `sessionStorage` oraz `document.cookie`; ciasteczko `refresh_token` w `context.cookies()` ma `httpOnly: true`, `sameSite: 'Strict'`, `path: '/api/auth'`,
  - `page.reload()` na `/` → sesja odtworzona przez ciasteczko `HttpOnly` (e-mail nadal widoczny),
  - `GuestOnlyRoute`: wejście na `/login` i `/register` jako zalogowany → przekierowanie na `/`,
  - wylogowanie przyciskiem „Wyloguj” → przekierowanie na `/login` → ponowne wejście na `/` przekierowuje na `/login`,
  - błędne hasło na `/login` → generyczny komunikat błędu `401` (`role="alert"`),
  - poprawne logowanie tymi samymi danymi → przekierowanie na `/`,
  - nieznana trasa `/nie-istnieje` → czytelny ekran `404` po polsku z działającym linkiem powrotnym.
  **Plik:** `e2e/web.spec.ts`. **Weryfikacja:** brak pozostawionych kont testowych w bazie; zero krytycznych błędów konsoli i `pageerror`. *(REQ-WEB-02, REQ-WEB-04..REQ-WEB-10, REQ-WEB-12, ADR-2)*
- [x] **T2** (`automation-tester`) Uruchomić testy E2E przy włączonym PostgreSQL (`npm run test:e2e:api && npm run test:e2e:pw`). **Pliki:** brak (weryfikacja). **Weryfikacja:** przechodzą zarówno `e2e/web.spec.ts`, jak i istniejące `e2e/health.spec.ts`, `e2e/auth.spec.ts`, `e2e/swagger.spec.ts` oraz testy API E2E (`apps/api/test/*.e2e-spec.ts`). *(REQ-WEB-12, ADR-2, ADR-5)*

---

## 5. QA w przeglądarce (`qa-engineer`)

- [x] **Q1** (`qa-engineer`) Wykonać eksploracyjną weryfikację aplikacji `@alert-cenowy/web` na `localhost` (uruchomiony PostgreSQL + API + web z proxy `/api`) w przeglądarce Chromium dla viewportu desktop (`1280x720`) oraz mobile (`375x812`):
  - scenariusze `/login`, `/register`, `/`, odświeżenie strony (utrzymanie sesji), wylogowanie, błędne hasło (`401`), zajęty e-mail (`409`), nieznana trasa (`404`),
  - karta statusu API/DB w stanie `OK` (i ręczne „Odśwież status”; w miarę możliwości weryfikacja zachowania `degraded`/`offline` przez przerwanie odpowiedzi lub DevTools offline),
  - dostępność i RWD: nawigacja klawiaturą (`Tab`, `Enter`, widoczny fokus), powiązanie `<label>`/`role="alert"`, brak poziomego przewijania (`overflow-x`) na `375px` i `1280px`, czytelność tekstów po polsku,
  - kontrola `localStorage`, `sessionStorage`, `document.cookie` oraz konsoli przeglądarki,
  - usunięcie kont testowych z bazy i zapisanie screenshotów (desktop + mobile) w `openspec/changes/add-web-frontend/test-evidence/`.
  **Pliki:** `openspec/changes/add-web-frontend/test-evidence/*.png`. **Weryfikacja:** komplet czytelnych dowodów bez prawdziwych tokenów/haseł na screenshotach. *(REQ-WEB-02, REQ-WEB-04..REQ-WEB-11)*
- [x] **Q2** (`qa-engineer`) Sporządzić raport `openspec/changes/add-web-frontend/qa-report.md` zawierający wynik weryfikacji każdego wymagania `REQ-WEB-01`..`REQ-WEB-12`, odnośniki do plików z `test-evidence/`, potwierdzenie braku tokenów w persistent storage oraz ewentualną listę defektów. **Plik:** `openspec/changes/add-web-frontend/qa-report.md`. **Weryfikacja:** brak wycieku sekretów/surowych tokenów w treści raportu. *(REQ-WEB-01..REQ-WEB-12)*

---

## 6. Code Review, końcowe `guardrails` i domknięcie etapu (`Koordynator`)

- [x] **D1** (`Koordynator` / `code-reviewer`) Przeprowadzić read-only przegląd zmian względem `proposal.md`, `specs/web/spec.md`, `design.md` i zasad bezpieczeństwa (max 3 cykle), zapisując historię i werdykt `APPROVED` / `CHANGES_REQUESTED` w `openspec/changes/add-web-frontend/review.md`. W razie `CHANGES_REQUESTED`: przekazać uwagi do `senior-developer` (dopisanie sekcji poprawek w `tasks.md`) → implementator → ponowne testy. **Plik:** `openspec/changes/add-web-frontend/review.md`. **Weryfikacja:** uzyskany werdykt `APPROVED` bez otwartych uwag blokujących. *(REQ-WEB-01..REQ-WEB-12)*
- [x] **D2** (`Koordynator`) Uruchomić pełną bramkę jakości `npm run guardrails` (`lint` + `format:check` + `audit` + `build` + `test:unit` + `test:e2e`) w katalogu głównym monorepo przy uruchomionym PostgreSQL. **Pliki:** brak (weryfikacja). **Weryfikacja:** wszystkie etapy obejmują `@alert-cenowy/web` i kończą się kodem wyjścia `0`. *(REQ-WEB-12, ADR-5)*
- [x] **D3** (`Koordynator` + `użytkownik`) Po uzyskaniu `APPROVED`, zielonego `npm run guardrails` i wyraźnej akceptacji użytkownika: odhaczyć **Etap 4.6** w `ROADMAP.md` (`- [x]`). Opcjonalnie (na polecenie użytkownika) zsynchronizować `openspec/specs/web/spec.md` i zarchiwizować zmianę do `openspec/changes/archive/YYYY-MM-DD-add-web-frontend/`. **Nie wykonywać `git commit` ani `git push` bez wyraźnej zgody użytkownika.** **Pliki:** `ROADMAP.md` (i opcjonalnie `openspec/specs/web/spec.md`). **Weryfikacja:** dokumentacja odzwierciedla stan repozytorium. *(domknięcie etapu)*

---

## 7. Poprawki — cykl review 1/3

Zadania naprawcze wynikające z przeglądu [review.md](./review.md) (werdykt `CHANGES_REQUESTED`, cykl `1/3`). **Zakres:** wyłącznie `apps/web/` (`frontend-implementer`), zero zmian w `apps/api/`, `packages/shared/` oraz `apps/web/package.json` (zostajemy przy `react-router@^8.5.5`).

- [ ] **R1-1** (`frontend-implementer`, `MAJOR`, `CR1-01`) Zabezpieczyć izolację sesji multi-tenant w `apps/web/src/lib/api/apiClient.ts` przed wyścigiem zmiany użytkownika na odpowiedzi `401`:
  - dodać sprawdzenie `if (requestEpoch !== sessionEpoch) { throw new SessionStaleError(); }` na samym początku obsługi `401` (**przed** blokiem `latestToken !== requestToken` oraz **przed** wywołaniem `refreshSession`),
  - w `apps/web/src/lib/api/apiClient.test.ts` dodać test jednostkowy scenariusza: żądanie `Q1` wysłane przez Użytkownika A (epoka `E1`) otrzymuje `401`, w locie następuje `logout` + `login` Użytkownika B (epoka `E2`, nowy `accessToken`) → `Q1` rzuca `SessionStaleError` i **nie** jest ponawiane z tokenem Użytkownika B.
  **Pliki:** `apps/web/src/lib/api/apiClient.ts`, `apps/web/src/lib/api/apiClient.test.ts`. **Weryfikacja:** nowy test jednostkowy oraz wszystkie dotychczasowe testy `apiClient.test.ts` przechodzą na zielono. *(REQ-WEB-02, REQ-WEB-03, ADR-3)*
- [ ] **R1-2** (`frontend-implementer`, `MINOR`, `CR1-02`) Dodać lekki type guard `isAuthResponse(body)` w `apps/web/src/lib/api/apiClient.ts` przed wywołaniem `onSessionRefreshed` w `refreshSession` (walidacja `accessToken` jako niepustego ciągu znaków oraz podstawowego kształtu obiektu `user`); w przypadku nieoczekiwanego kształtu odpowiedzi `200 OK` (np. błąd proxy/HTML/brak pól) rzucić bezpieczny błąd (`ApiError`) bez wywoływania `onSessionRefreshed`. Dodać test jednostkowy w `apps/web/src/lib/api/apiClient.test.ts`. **Pliki:** `apps/web/src/lib/api/apiClient.ts`, `apps/web/src/lib/api/apiClient.test.ts`. **Weryfikacja:** niepoprawne ciało `200 OK` z `/api/auth/refresh` nie zanieczyszcza stanu sesji; test jednostkowy zielony. *(REQ-WEB-03, ADR-3, ADR-4)*
- [ ] **R1-3** (`frontend-implementer`, `MINOR`, `CR1-03`, `A11Y-02`) Naprawić powiązanie `aria-describedby` oraz fokus w `apps/web/src/components/ui/Input.tsx`:
  - usunąć wiszący identyfikator `hintId` przy jednoczesnym `hint` i `error` (preferowane dla pola hasła: renderować `hint` także wtedy, gdy obecny jest `error`, aby użytkownik nadal widział wymagania hasła, a `aria-describedby` zawsze wskazywało istniejące węzły DOM),
  - dodać jawne klasy fokusu `focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600` na `<input>`,
  - dodać testy jednostkowe/komponentowe w `apps/web/src/components/ui/Input.test.tsx` (lub w `RegisterPage.test.tsx`) sprawdzające brak wiszących ID w `aria-describedby` dla przypadków `(hint)`, `(error)` oraz `(hint + error)`.
  **Pliki:** `apps/web/src/components/ui/Input.tsx`, `apps/web/src/components/ui/Input.test.tsx` *(lub `apps/web/src/features/auth/RegisterPage.test.tsx`)*. **Weryfikacja:** każdy ID w `aria-describedby` istnieje w DOM; klasy `focus-visible` obecne; testy zielone. *(REQ-WEB-11)*
- [ ] **R1-4** (`frontend-implementer`, `MINOR`, `CR1-04`, `UX-01`) Zaktualizować `apps/web/src/features/health/HealthStatusCard.tsx`, aby w stanie `offline` wyświetlać `—` dla pól `Czas działania API` oraz `Ostatnie sprawdzenie` zamiast nieaktualnych wartości z `healthQuery.data` po wcześniejszym stanie `ok`. Dodać test przejścia `ok -> offline` w `apps/web/src/features/health/HealthStatusCard.test.tsx`. **Pliki:** `apps/web/src/features/health/HealthStatusCard.tsx`, `apps/web/src/features/health/HealthStatusCard.test.tsx`. **Weryfikacja:** po przejściu z `ok` do `offline` stare metryki nie są prezentowane jako bieżące; test zielony. *(REQ-WEB-09, REQ-WEB-11)*
- [ ] **R1-5** (`frontend-implementer`, `MINOR`, `CR1-05`) Wyeliminować ostrzeżenia ESLint `react-refresh/only-export-components` oraz martwy kod w warstwie auth:
  - wydzielić kontekst (`AuthContext`, typy) oraz hook `useAuth` z `apps/web/src/features/auth/AuthContext.tsx` do osobnych modułów (np. `apps/web/src/features/auth/authContext.ts` i `apps/web/src/features/auth/useAuth.ts`), zachowując eksport komponentu `AuthProvider` w `AuthContext.tsx` i aktualizując importy w `apps/web/`,
  - usunąć martwy kod w `apps/web/src/features/auth/authApi.ts` albo sparametryzować funkcje o `client: ApiClient = apiClient` i użyć ich w `AuthContext.tsx` (preferowane czyste, minimalne użycie lub usunięcie duplikatów).
  **Pliki:** `apps/web/src/features/auth/AuthContext.tsx`, `apps/web/src/features/auth/authContext.ts`, `apps/web/src/features/auth/useAuth.ts`, `apps/web/src/features/auth/authApi.ts` (+ aktualizowane importy i testy w `apps/web/src/`). **Weryfikacja:** `npm run lint` raportuje `0 errors, 0 warnings`; brak nieużywanych funkcji w `authApi.ts`; `npm run test:web` przechodzi na zielono. *(REQ-WEB-01, REQ-WEB-12, ADR-5)*
- [ ] **R1-6** (`frontend-implementer`, `MINOR`, `CR1-06`, `A11Y-02`) Zwiększyć obszar dotyku (touch target) na inline linkach nawigacyjnych w `apps/web/src/features/auth/LoginPage.tsx` oraz `apps/web/src/features/auth/RegisterPage.tsx` przez dodanie klas `inline-block py-1`. **Pliki:** `apps/web/src/features/auth/LoginPage.tsx`, `apps/web/src/features/auth/RegisterPage.tsx`. **Weryfikacja:** zachowane istniejące testy `LoginPage.test.tsx` i `RegisterPage.test.tsx` oraz czysty `build`/`lint`/`format:check`. *(REQ-WEB-11)*
- [ ] **R1-7** (`frontend-implementer`) Uruchomić weryfikację po poprawkach cyklu `1/3`: `npm run build:web && npm run test:web && npm run lint && npm run format:check`. **Pliki:** brak (weryfikacja). **Weryfikacja:** `0 errors, 0 warnings` w ESLint, czysty Prettier, zielony build i 100% testów Vitest/RTL. *(REQ-WEB-12, ADR-5)*

---

## Zależności i ścieżka krytyczna

1. **Warstwa bazowa:** `S1` → `S2` → `S3` → `S4` → `S5` (`@alert-cenowy/shared` dual CJS+ESM + `ApiErrorResponse`).
2. **Konfiguracja monorepo:** (`S5`) → `C1` → `C2` → `C3` → `C4` (root `package.json`, `eslint.config.mjs`, `playwright.config.ts`).
3. **Implementacja `apps/web/`:**
   - `F1` (inicjalizacja pakietu i narzędzi) → równolegle (`F2`, `F5`, `F7`),
   - `F2` → `F3` (`apiClient`) → `F4` (`queryClient` + `authApi` + `healthApi`) → `F6` (`AuthContext`),
   - (`F6`, `F7`) → `F8` (`routeGuards` + `NotFoundPage`),
   - (`F5`, `F6`, `F7`) → równolegle (`F9` `LoginPage`, `F10` `RegisterPage`),
   - (`F2`, `F4`, `F7`) → `F11` (`HealthStatusCard`) → `F12` (`WatchersPlaceholder` + `DashboardPage`),
   - (`F8`, `F9`, `F10`, `F12`) → `F13` (`AppRouter` + `main.tsx`) → `F14` (weryfikacja FE).
4. **Weryfikacja końcowa:** (`C3`, `F14`) → `T1` → `T2` → (`Q1` → `Q2`) → `D1` → `D2` → `D3`.

---

## Ryzyka i bramki weryfikacyjne

1. **Bramka CJS/ESM (`S3`, `S5`, `F1`):** jeśli `ts-jest` zgłosi błąd na importach `./*.js` lub Vite zgłosi brak nazwanego eksportu z `@alert-cenowy/shared`, zatrzymać się na `S5`/`F1` i zweryfikować `exports`, `dist/esm/package.json` oraz `moduleNameMapper`.
2. **Bramka audytu zależności (`C1`, `F1`):** nowe `devDependencies` (ESLint plugins, Vite, Vitest, `jsdom`) muszą przejść `npm run audit` (`high` / `--omit=dev moderate`) bez obniżania progów.
3. **Bramka *single-flight refresh* i `StrictMode` (`F3`, `F6`):** podwójny mount w `<StrictMode>` nie może wysłać 2 równoległych `POST /api/auth/refresh`, a `logout()` w trakcie refreshu nie może ponownie zalogować użytkownika (`sessionEpoch`).
4. **Bramka `SameSite=Strict` w dev i E2E (`F1`, `C3`, `T1`):** proxy `/api` musi być ustawione jawnie zarówno w `server.proxy`, jak i `preview.proxy`; `e2e/web.spec.ts` komunikuje się wyłącznie z `127.0.0.1:4173`, a istniejące testy E2E zachowują `baseURL` na `127.0.0.1:3100`.
5. **Bramka `503` na `GET /api/health/ready` (`F2`, `F4`, `F11`):** odpowiedź `503` ma ciało `ReadinessResponse`, nie `ApiErrorResponse` — musi zostać obsłużona bezpiecznym type guardem `isReadinessResponse`.
6. **Brak regresji backendu (`S4`, `T2`, `D1`):** zero zmian w logice `apps/api/src/modules/auth/`, `health/`, `configure-app.ts`, `swagger.ts` oraz `prisma/`.

# Proposal: Aplikacja frontendowa `apps/web` (`add-web-frontend`)

## Problem i cel biznesowy

Etap 4 dostarczył bezpieczne API autentykacji oparte na tokenach JWT (`accessToken` w JSON body + `refreshToken` w ciasteczku `HttpOnly` z rotacją i *reuse detection*), a Etap 4.5 udokumentował je w Swaggerze (`/api/docs`). Projekt **Alert Cenowy (OLX & Vinted)** nie posiada jednak jeszcze warstwy prezentacji (UI), z której użytkownik końcowy mógłby założyć konto, zalogować się, utrzymać sesję po odświeżeniu strony i sprawdzić kondycję backendu.

Zgodnie z **Etapem 4.6** w [ROADMAP.md](../../../ROADMAP.md) celem zmiany jest inicjalizacja oddzielnej aplikacji frontendowej `apps/web/` (`@alert-cenowy/web`) w monorepo oraz wdrożenie minimalnego, bezpiecznego zakresu MVP (rejestracja, logowanie, wylogowanie, chroniony dashboard z danymi użytkownika i statusem API/bazy danych oraz placeholder na alerty z Etapu 5). Rozwiązanie ma stworzyć gotowy, przetestowany fundament pod ekrany `Watchers` (Etap 5) oraz przegląd ofert i klasyfikacji AI (Etap 8).

## Zakres zmian

### In scope
- Inicjalizacja pakietu `apps/web/` (`@alert-cenowy/web`) w istniejącym npm workspaces z konfiguracją:
  - **React 19 + Vite + TypeScript** (`strict: true`, dziedziczenie z `tsconfig.base.json`),
  - **Tailwind CSS v4** (`@tailwindcss/vite`),
  - **React Router v8** (`react-router`, tryb SPA, `^8.5.5`),
  - **`@tanstack/react-query`** (`QueryClientProvider`) dla stanu serwerowego (`GET /api/auth/me`, `GET /api/health`, `GET /api/health/ready`, mutacje auth),
  - **`@tanstack/react-form`** (`useForm` + `useMutation` w custom hookach `useLoginForm.ts` i `useRegisterForm.ts`),
  - **`i18next` + `react-i18next`** (typowany słownik `pl.json` + `i18next.d.ts`, gotowy na przyszłe języki).
- Współdzielenie typów i stałych walidacyjnych z pakietu `@alert-cenowy/shared` (`AuthUser`, `AuthResponse`, `LoginRequest`, `RegisterRequest`, `HealthResponse`, `ReadinessResponse`, `AUTH_PASSWORD_MIN_LENGTH`, `AUTH_PASSWORD_MAX_LENGTH`, `AUTH_EMAIL_MAX_LENGTH`).
- Lekki wrapper na natywny `fetch` (`apiClient`):
  - `credentials: 'include'` (automatyczne przesyłanie ciasteczka `HttpOnly` `refresh_token`),
  - dołączanie nagłówka `Authorization: Bearer <accessToken>`,
  - typowana obsługa błędów NestJS (`{ statusCode, message, error }`),
  - mechanizm **single-flight refresh** przy `401` (dokładnie jedno równoległe `POST /api/auth/refresh`, następnie jednokrotne ponowienie oryginalnego żądania; bez pętli i bez automatycznego odświeżania dla `/auth/login`, `/auth/register`, `/auth/refresh`, `/auth/logout`).
- Lekki `AuthContext` przechowujący `user` i `accessToken` **wyłącznie w pamięci RAM** (bez `localStorage` i `sessionStorage`), wraz z cichym bootstrapem sesji przy starcie aplikacji przez `POST /api/auth/refresh`.
- Ekrany MVP z interfejsem w języku polskim (kod, nazwy plików i identyfikatory po angielsku):
  1. `/login` — formularz logowania (email + hasło, walidacja zgodna ze stałymi z `@alert-cenowy/shared` i kontraktem `LoginDto`, obsługa błędów `400`/`401`, link do `/register`, `GuestOnlyRoute` przekierowujący zalogowanych na `/`).
  2. `/register` — formularz rejestracji (email + hasło + potwierdzenie hasła, walidacja zgodna z `RegisterDto`, obsługa błędów `400`/`409`, link do `/login`, `GuestOnlyRoute` przekierowujący zalogowanych na `/`).
  3. `/` (chroniony Dashboard) — dostępny przez `ProtectedRoute` (stan ładowania podczas bootstrapu sesji, przekierowanie niezalogowanych na `/login`), prezentujący:
     - dane zalogowanego użytkownika pobrane z `GET /api/auth/me` oraz przycisk „Wyloguj” (`POST /api/auth/logout` -> wyczyszczenie sesji w pamięci i cache zapytań + przekierowanie na `/login`),
     - kartę statusu API i bazy danych (`GET /api/health` oraz `GET /api/health/ready`, czytelne stany *OK / degraded (503) / offline / ładowanie*, ręczne odświeżanie),
     - sekcję placeholder zapowiadającą Etap 5 („Twoje alerty / Watchers — wkrótce”).
  4. Obsługa nieznanych tras (`*` — strona 404 lub przekierowanie; patrz otwarte pytania).
- Semantyczny HTML, responsywność (mobile + desktop) oraz wymagania dostępności (a11y: `<label>`, `aria-*`, `role="alert"`, kontrasty, nawigacja klawiaturą).
- Konfiguracja testów jednostkowych i komponentowych: **Vitest + React Testing Library** (`@testing-library/react`, `@testing-library/user-event`, `@testing-library/jest-dom`) + `jsdom`.
- Rozszerzenie testów E2E **Playwright** w istniejącym katalogu `e2e/` i `playwright.config.ts` (uruchamianie API + `apps/web` oraz pełny przepływ UI w Chromium).
- Podpięcie `apps/web/` do skryptów monorepo oraz pełnej bramki jakości `npm run guardrails` (`lint`, `format`/`format:check`, `audit`, `build`, `test:unit`, `test:e2e`).

### Out of scope
- Zmiany w kontraktach lub logice backendowych endpointów `apps/api/src/modules/auth/` i `apps/api/src/modules/health/` (wykorzystujemy istniejące API bez modyfikacji).
- CRUD alertów (`Watchers`) — Etap 5.
- Integracja z OLX i Vinted oraz wyświetlanie ofert — Etapy 6–8.
- Klasyfikacja AI (Gemini Decisions) i historia cen — Etap 8.
- Resetowanie hasła, weryfikacja adresu e-mail, logowanie OAuth/SSO, 2FA/MFA, zarządzanie listą aktywnych sesji.
- Powiadomienia Web Push / PWA, e-mail, SMS lub komunikatory — Etap 9.
- Konteneryzacja frontendu (Dockerfile / Nginx / Docker Compose) — Etap 10.
- Motyw ciemny/jasny (dark mode toggle) oraz dodatkowe języki poza `pl` (infrastruktura `i18next` + `react-i18next` z polskim słownikiem `pl.json` jest gotowa na przyszłość).

## Wpływ na użytkowników, bezpieczeństwo i dane

- **Ochrona tokenów i minimalizacja ryzyka XSS:** `accessToken` i dane `user` są przechowywane wyłącznie w pamięci RAM (`AuthContext`). Aplikacja **nie zapisuje** żadnych tokenów ani danych uwierzytelniających w `localStorage`, `sessionStorage` ani w niezabezpieczonych ciasteczkach JS. `refreshToken` pozostaje niedostępny dla JavaScriptu (ciasteczko `HttpOnly`, `SameSite=Strict`, `Path=/api/auth`).
- **Ochrona przed fałszywym *reuse detection*:** równoległe błędy `401` na chronionych endpointach uruchamiają dokładnie jedno współdzielone żądanie `POST /api/auth/refresh` (*single-flight refresh*). Zapobiega to wysłaniu tego samego zrotowanego ciasteczka `refresh_token` dwukrotnie i przypadkowemu unieważnieniu wszystkich sesji użytkownika przez backend.
- **Ochrona przed *user enumeration* i wyciekiem informacji:** ekran `/login` wyświetla generyczny komunikat błędu dla statusu `401`. Karta statusu API/DB oraz błędy formularzy nigdy nie prezentują surowych śladów stosu, zmiennych środowiskowych, `DATABASE_URL` ani wewnętrznych szczegółów sterownika bazy danych.
- **Izolacja danych per użytkownik (multi-tenant):** przy wylogowaniu lub błędzie odświeżenia sesji aplikacja czyści zarówno stan `AuthContext`, jak i prywatne wpisy cache w TanStack Query, aby kolejny użytkownik korzystający z tej samej przeglądarki nie zobaczył danych poprzedniego konta.
- **Zewnętrzne serwisy i anty-boty:** aplikacja `apps/web/` nie komunikuje się bezpośrednio z OLX ani Vinted (brak kwestii CAPTCHA/blokad).
- **Kompatybilność wsteczna i jakość:** istniejące testy API (`@alert-cenowy/api`) i pakietu `@alert-cenowy/shared` pozostają bez zmian; `npm run guardrails` weryfikuje cały monorepo łącznie z `apps/web/`.

## Dotknięte domeny

- `specs/web/` — nowa domena opisująca aplikację frontendową `@alert-cenowy/web`: konfigurację monorepo i współdzielenie kontraktów, bootstrap i przechowywanie sesji w RAM, `apiClient` z *single-flight refresh*, routing SPA i ochronę tras, formularze `/login` i `/register`, wylogowanie, dashboard (`/`) z profilem użytkownika, kartę statusu API/DB, placeholder sekcji Watchers, wymagania a11y/RWD oraz testy i bramkę `npm run guardrails`.

## Zatwierdzone decyzje projektowe

1. **Stos frontendowy:** React 19 + Vite + TypeScript (`strict: true`) + Tailwind CSS v4 (`@tailwindcss/vite`).
2. **Routing:** React Router v8 (`react-router`, tryb SPA, `^8.5.5`).
3. **Stan, formularze, i18n i komunikacja z API:** własny lekki `apiClient` na natywnym `fetch` + `@tanstack/react-query` + `@tanstack/react-form` (`useLoginForm.ts`, `useRegisterForm.ts`) + `i18next` / `react-i18next` (`pl.json`) + `AuthProvider` (`authContext.ts` / `useAuth.ts`) wyłącznie w pamięci RAM (brak `localStorage`/`sessionStorage`).
4. **Testy:** Vitest + React Testing Library + `jsdom` dla testów jednostkowych/komponentowych oraz istniejący Playwright (`e2e/`, `playwright.config.ts`) dla testów E2E w Chromium.
5. **Język:** interfejs użytkownika (teksty, etykiety, komunikaty błędów) po polsku; kod, nazwy plików, identyfikatory i konfiguracja po angielsku.

## Otwarte pytania do użytkownika

Poniższe drobne decyzje UX/konfiguracyjne mają sugerowaną wartość domyślną, ale warto potwierdzić je przed przejściem do implementacji:

1. **Zachowanie trasy fallback (`*`):** czy nieznany adres URL ma wyświetlać dedykowaną stronę `404` z linkiem powrotnym (rekomendowane dla jasności UX), czy automatycznie przekierowywać na `/` (zalogowany) / `/login` (gość)?
2. **Powrót na żądaną stronę po logowaniu:** czy po przekierowaniu z chronionej trasy na `/login` aplikacja powinna zapamiętywać oryginalny adres i wracać na niego po udanym logowaniu, czy w MVP zawsze kierować na `/`? (Rekomendacja MVP: zawsze na `/`, z prostym rozszerzeniem w Etapie 5).
3. **Cykliczne odświeżanie statusu API/DB:** czy karta statusu na `/` ma odświeżać się automatycznie w tle (np. co 30 s), czy wyłącznie przy wejściu na ekran oraz po kliknięciu przycisku „Odśwież status”? (Rekomendacja: przy wejściu + ręczny przycisk; interwał opcjonalny).
4. **Komunikacja z API w lokalnym środowisku i Playwright E2E:** użycie proxy deweloperskiego/podglądu Vite (`/api` -> `apps/api`) upraszcza pracę z ciasteczkiem `HttpOnly` `SameSite=Strict` w jednym originie, podczas gdy bezpośredni adres URL API wymaga zgodnego `CORS_ORIGIN` (`localhost` vs `127.0.0.1`). Dokładny wariant doprecyzuje `architect` w `design.md`.

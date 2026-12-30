# Raport QA: Aplikacja frontendowa `apps/web` (`add-web-frontend`)

- **Data weryfikacji:** 2026-12-30
- **Środowisko:** lokalne (Linux, Node `v24.24.0`, npm `11.21.3`, Chromium headless przez Playwright)
- **Adresy tymczasowych serwerów:**
  - API: `http://127.0.0.1:3100` (`AUTH_COOKIE_SECURE=false`, `SWAGGER_ENABLED=true`, testowe sekrety JWT zgodne z `playwright.config.ts`)
  - Frontend (`vite preview` z proxy `/api`): `http://127.0.0.1:4173` (`VITE_API_PROXY_TARGET=http://127.0.0.1:3100`)
- **Viewporty:** desktop (`1280x720`) oraz mobile (`375x812`, `isMobile: true`, `hasTouch: true`)
- **Werdykt końcowy QA:** **PASS** *(wszystkie scenariusze krytyczne i wymagania `REQ-WEB-01`..`REQ-WEB-12` zaliczone; zgłoszono 2 drobne, nieblokujące obserwacje UX/a11y do rozważenia w Code Review `D1`)*

> **Bezpieczeństwo raportu i dowodów:** W raporcie i na screenshotach nie występują żadne prawdziwe tokeny JWT, wartości ciasteczek ani hasła w postaci jawnej (pola haseł na screenshotach walidacji/błędów są zamaskowane `••••`). Konto testowe używało syntetycznego prefiksu `qa-web-<uuid>@example.local`.

---

## 1. Tabela weryfikacji wymagań `REQ-WEB-01`..`REQ-WEB-12`

| ID | Wymaganie | Werdykt | Dowód | Uwagi |
| --- | --- | --- | --- | --- |
| `REQ-WEB-01` | Inicjalizacja `@alert-cenowy/web` i współdzielenie kontraktów `@alert-cenowy/shared` | **PASS** | `01-login-guest-desktop.png`, `04-dashboard-ok-desktop.png` | Zbudowane artefakty `packages/shared/dist/{cjs,esm}`, `apps/api/dist`, `apps/web/dist`. Wszystkie importy domenowe/walidacyjne (`apiError.ts`, `apiClient.ts`, `healthApi.ts`, `authApi.ts`, `AuthContext.tsx`, `RegisterPage.tsx`, `validation.ts`) pochodzą z `@alert-cenowy/shared` (zero duplikacji stałych). |
| `REQ-WEB-02` | Sesja wyłącznie w pamięci RAM i cichy bootstrap (`POST /api/auth/refresh`) | **PASS** | `01-login-guest-desktop.png`, `04-dashboard-ok-desktop.png` | Gość otwierający `/` trafia na `/login` bez komunikatu błędu (`alerts=0`). Po `page.reload()` na `/` `POST /api/auth/refresh` zwraca `200`, sesja jest odtwarzana. Brak jakichkolwiek odwołań do `localStorage`/`sessionStorage`/`document.cookie` w `apps/web/src/`. Symulowane `500` podczas bootstrapu wykonało dokładnie **1** próbę refresh (brak pętli) i pokazało ostrzeżenie. |
| `REQ-WEB-03` | `apiClient`, typowane błędy i *single-flight refresh* | **PASS** | `08-register-conflict-desktop.png`, `09-login-401-desktop.png`, `05-dashboard-degraded-desktop.png` | Weryfikacja integracyjna na żywym API: `401` na `/api/auth/login` nie uruchamia dodatkowego `POST /api/auth/refresh`, `409` na `/api/auth/register` i `503 ReadinessResponse` na `/api/health/ready` są parsowane poprawnie. (Równoległe `401` i `sessionEpoch` pokryte przez `apiClient.test.ts` — wg `tasks.md` `F3`/`F14`.) |
| `REQ-WEB-04` | Ochrona tras i routing SPA (`ProtectedRoute`, `GuestOnlyRoute`, `*`) | **PASS** | `01-login-guest-desktop.png`, `07-not-found-auth-desktop.png`, `10-not-found-guest-desktop.png`, `16-not-found-mobile.png` | Gość na `/` → `/login`; zalogowany na `/login` oraz `/register` → `/`; nieznana trasa `/nie-istnieje` renderuje polski ekran `404` z linkiem powrotnym na `/` (zalogowany) lub `/login` (gość). Oba linki działają poprawnie. |
| `REQ-WEB-05` | Rejestracja użytkownika (`/register`) | **PASS** | `03-register-validation-desktop.png`, `08-register-conflict-desktop.png`, `12-register-mobile.png` | Walidacja kliencka blokuje wysyłkę (`httpSent=0`) dla złego e-maila, hasła `< 8` znaków i niezgodnego potwierdzenia, ustawiając `aria-invalid="true"`, `aria-describedby` i 3 błędy `role="alert"`. Payload `POST /api/auth/register` zawiera wyłącznie `["email","password"]` (bez `confirmPassword`), e-mail jest normalizowany (`trim().toLowerCase()`). Zajęty e-mail zwraca `409` z komunikatem `role="alert"`. |
| `REQ-WEB-06` | Logowanie użytkownika (`/login`) | **PASS** | `01-login-guest-desktop.png`, `02-login-focus-desktop.png`, `09-login-401-desktop.png`, `11-login-mobile.png` | Pole hasła nie ma `minLength` (`autoComplete="current-password"`), krótkie niepuste hasło (`abc`) trafia do API (`401`). Błędne hasło oraz nieistniejący e-mail wyświetlają identyczny generyczny komunikat „Nieprawidłowy adres e-mail lub hasło.” (`role="alert"`). Wysłanie klawiszem `Enter` i normalizacja e-maila działają poprawnie. |
| `REQ-WEB-07` | Wylogowanie (`POST /api/auth/logout`) | **PASS** | `01-login-guest-desktop.png` | Kliknięcie „Wyloguj” przekierowuje na `/login`. Ponowne wejście na `/` przekierowuje na `/login` bez alertów błędów sesji. |
| `REQ-WEB-08` | Dashboard chroniony (`/`) i profil (`GET /api/auth/me`) | **PASS** | `04-dashboard-ok-desktop.png`, `13-dashboard-ok-mobile.png` | Wyświetla pełny adres e-mail użytkownika oraz sformatowaną datę utworzenia konta (`30 grudnia 2026`). Brak `accessToken`, `refreshToken`, `passwordHash` czy `DATABASE_URL` w DOM. Długi e-mail w nagłówku desktopowym jest estetycznie skracany (`ellipsis`). |
| `REQ-WEB-09` | Karta statusu API i bazy danych (`health` / `ready`) | **PASS** | `04-dashboard-ok-desktop.png`, `05-dashboard-degraded-desktop.png`, `06-dashboard-offline-desktop.png`, `13-dashboard-ok-mobile.png`, `14-dashboard-degraded-mobile.png`, `15-dashboard-offline-mobile.png` | Wszystkie stany (`OK`, `degraded (503)`, `offline`) wyraźnie rozróżnione kolorem, symbolem (`✓`, `!`, `×`) i tekstem. W stanie `degraded (503)` rozróżnia „Działa (OK)” dla API oraz „Niedostępna (down)” dla PostgreSQL bez wycieku `DATABASE_URL`/stack trace'a. Przycisk „Odśwież status” wysyła oba żądania i poprawnie przywraca stan `OK` po awarii. *(Zobacz obserwacja UX-01 poniżej.)* |
| `REQ-WEB-10` | Sekcja placeholder dla alertów (*Watchers* — Etap 5) | **PASS** | `04-dashboard-ok-desktop.png`, `13-dashboard-ok-mobile.png` | Widoczna sekcja „Twoje alerty / Watchers — wkrótce” z etykietą „Etap 5 — wkrótce” oraz opisem monitorowania OLX i Vinted. Brak fałszywych danych i nieaktywnych formularzy CRUD. |
| `REQ-WEB-11` | Dostępność (a11y), język UI i responsywność (RWD) | **PASS** | `02-login-focus-desktop.png`, `03-register-validation-desktop.png`, `11-login-mobile.png`..`16-not-found-mobile.png` | `<html lang="pl">`, tytuł `Alert Cenowy`, pojedynczy `<h1>` na każdym ekranie, semantyczne landmarki (`header`, `main`, `nav`, `section`), powiązane `<label htmlFor>`, `autoComplete`, `role="alert"`/`aria-invalid`/`aria-describedby`. Nawigacja `Tab`/`Enter` z wyraźnym fokusem. Zero poziomego przewijania na `375x812` i `1280x720`. *(Zobacz obserwacja A11Y-02 poniżej.)* |
| `REQ-WEB-12` | Testy jednostkowe/komponentowe, Playwright E2E i `guardrails` | **PASS** | *(weryfikacja w `tasks.md` sekcja 4 `T1`–`T2`)* | Pakiet `e2e/web.spec.ts` istnieje i w zadaniach `T1`–`T2` został uruchomiony oraz zaliczony. Pełne `npm run guardrails` jest zaplanowane w zadaniu `D2`. |

---

## 2. Wyniki przekrojowych sprawdzeń jakości

### 2.1 Bezpieczeństwo magazynów przeglądarki i ciasteczka `refresh_token`

| Punkt kontrolny | Stan | Szczegóły |
| --- | --- | --- |
| `window.localStorage` (po rejestracji i po `page.reload()`) | **PASS** | Puste (`keys: []`), brak tokenów JWT i danych użytkownika. |
| `window.sessionStorage` (po rejestracji i po `page.reload()`) | **PASS** | Puste (`keys: []`), brak tokenów JWT i danych użytkownika. |
| `document.cookie` (po rejestracji i po `page.reload()`) | **PASS** | Puste (`length: 0`), `refresh_token` niedostępny z JavaScript. |
| Atrybuty ciasteczka `refresh_token` (`context.cookies()`) | **PASS** | `httpOnly: true`, `sameSite: "Strict"`, `path: "/api/auth"`, `secure: false` (zgodnie z lokalnym HTTP `AUTH_COOKIE_SECURE=false`), długość wartości > 20. |
| Kod źródłowy `apps/web/src/` (bez testów) | **PASS** | `grep` potwierdził zero odwołań do `localStorage`, `sessionStorage` i `document.cookie`. |
| Wycieki w DOM | **PASS** | Brak `accessToken`, `refreshToken`, `passwordHash`, `DATABASE_URL`, stack trace'ów na sprawdzonych ekranach. |

### 2.2 Responsywność (`overflow-x`) — `scrollWidth <= innerWidth`

Wszystkie sprawdzone ekrany przeszły bez poziomego przewijania:

- **Desktop (`1280x720`):** `/login`, `/register` (walidacja i `409`), `/` (`OK`, `degraded`, `offline`), `/nie-istnieje` (gość i zalogowany) — **PASS**.
- **Mobile (`375x812`):** `/login`, `/register`, `/` (`OK`, `degraded`, `offline`), `/nie-istnieje` — **PASS**.

### 2.3 Dostępność (a11y) i język

- `<html lang="pl">`, `<title>Alert Cenowy</title>`, całość widocznych komunikatów po polsku.
- Każdy ekran ma dokładnie jeden `<h1>` (`Zaloguj się`, `Utwórz konto`, `Panel użytkownika`, `Nie znaleziono strony`).
- Landmarki na Dashboardzie: `header: 1`, `main: 1`, `nav: 1`, `section: 3`.
- Wszystkie `<input>` na `/login` i `/register` mają jawny `<label htmlFor>` oraz poprawne `autoComplete` (`email`, `current-password`, `new-password`).
- Przyciski na mobile (`Zaloguj się`, `Wyloguj`, `Odśwież status`) mają wysokość `40px`.
- Widoczny stan fokusu przy nawigacji klawiaturą (`Tab`) oraz poprawne zatwierdzanie formularza klawiszem `Enter`.

### 2.4 Konsola przeglądarki i sieć

- **`pageerror`:** `0` błędów (desktop + mobile).
- **Nieoczekiwane `console.error`:** `0`.
- **Oczekiwane komunikaty sieciowe wywołane scenariuszami testowymi:**
  - `401` na `/api/auth/refresh` (start gościa, sprawdzenie ochrony `/` po wylogowaniu, odpytanie po `logout`),
  - `401` na `/api/auth/login` (błędne hasło, nieistniejący e-mail, krótkie hasło `abc`),
  - `409` na `/api/auth/register` (duplikat e-maila),
  - symulowane przez `page.route`: `503` na `/api/health/ready` (`degraded`), `net::ERR_CONNECTION_REFUSED` na `/api/health` i `/api/health/ready` (`offline`), `500` na `/api/auth/refresh` (bootstrap).

---

## 3. Wykryte obserwacje / drobne defekty UX (nieblokujące)

Brak defektów blokujących (`Blocker` / `Major`). Podczas inspekcji wizualnej screenshotów odnotowano dwie drobne obserwacje do rozważenia podczas Code Review (`D1`):

1. **`UX-01` (Low) — Nieaktualne `uptimeSeconds` i `timestamp` w stanie `offline` karty statusu**
   - **Dowody:** [06-dashboard-offline-desktop.png](./test-evidence/06-dashboard-offline-desktop.png), [15-dashboard-offline-mobile.png](./test-evidence/15-dashboard-offline-mobile.png)
   - **Kroki reprodukcji:**
     1. Zaloguj się i otwórz `/` (karta statusu pokazuje `OK`, `Czas działania API: 2 s` / `5 s`).
     2. Zablokuj odpowiedzi `/api/health` i `/api/health/ready` (offline / `route.abort`) i kliknij „Odśwież status”.
   - **Obserwacja:** Karta poprawnie przechodzi w stan `× Offline — brak połączenia` oraz ustawia `Proces API: Niedostępny (offline)` i `Baza PostgreSQL: Nieznany`, ale nadal wyświetla stare wartości z poprzedniego udanego wywołania: `Czas działania API: 2 s` (desktop) / `5 s` (mobile) oraz `Ostatnie sprawdzenie: 30 gru 2026, 09:19`. Przyczyną jest zachowanie poprzedniego `healthQuery.data` przez TanStack Query po błędzie refetchu (`apps/web/src/features/health/HealthStatusCard.tsx`).
   - **Rekomendacja:** W stanie `offline` wyświetlać `—` dla `Czas działania API` albo jawnie oznaczyć pole jako ostatnią znaną wartość (np. „Ostatni znany czas działania”).

2. **`A11Y-02` (Info / Low) — Domyślny czarny `outline` fokusu i wysokość inline linków na mobile**
   - **Dowody:** [02-login-focus-desktop.png](./test-evidence/02-login-focus-desktop.png), [11-login-mobile.png](./test-evidence/11-login-mobile.png)
   - **Obserwacja:** Na polu hasła po `Tab` widoczny jest bardzo wyraźny czarny `outline: solid` z domyślnego stylu przeglądarki (spełnia wymaganie widocznego fokusu, choć można go wizualnie ujednolicić z paletą `blue-600`). Inline link „Zarejestruj się” ma wysokość `19px` (standardowe zachowanie linku w linii tekstu; warto rozważyć lekkie zwiększenie paddingu dotykowego na mobile w przyszłości).

---

## 4. Spis dowodów testowych (`test-evidence/`)

### Desktop (`1280x720`)
- [01-login-guest-desktop.png](./test-evidence/01-login-guest-desktop.png) — przekierowanie gościa z `/` na `/login` bez błędów sesji
- [02-login-focus-desktop.png](./test-evidence/02-login-focus-desktop.png) — nawigacja klawiaturą (`Tab`) i widoczny fokus na `/login`
- [03-register-validation-desktop.png](./test-evidence/03-register-validation-desktop.png) — walidacja po stronie klienta na `/register` (`role="alert"`, `aria-invalid`)
- [04-dashboard-ok-desktop.png](./test-evidence/04-dashboard-ok-desktop.png) — Dashboard `/` w stanie `OK` (profil, status API/DB, placeholder *Watchers*)
- [05-dashboard-degraded-desktop.png](./test-evidence/05-dashboard-degraded-desktop.png) — Dashboard `/` w symulowanym stanie `degraded (503)`
- [06-dashboard-offline-desktop.png](./test-evidence/06-dashboard-offline-desktop.png) — Dashboard `/` w symulowanym stanie `offline`
- [07-not-found-auth-desktop.png](./test-evidence/07-not-found-auth-desktop.png) — strona `404` dla zalogowanego użytkownika (link na `/`)
- [08-register-conflict-desktop.png](./test-evidence/08-register-conflict-desktop.png) — błąd `409 Conflict` na `/register` dla zajętego e-maila
- [09-login-401-desktop.png](./test-evidence/09-login-401-desktop.png) — generyczny błąd `401` na `/login` (ochrona przed *user enumeration*)
- [10-not-found-guest-desktop.png](./test-evidence/10-not-found-guest-desktop.png) — strona `404` dla gościa (link na `/login`)

### Mobile (`375x812`)
- [11-login-mobile.png](./test-evidence/11-login-mobile.png) — ekran `/login` na mobile
- [12-register-mobile.png](./test-evidence/12-register-mobile.png) — ekran `/register` na mobile
- [13-dashboard-ok-mobile.png](./test-evidence/13-dashboard-ok-mobile.png) — Dashboard `/` w stanie `OK` na mobile
- [14-dashboard-degraded-mobile.png](./test-evidence/14-dashboard-degraded-mobile.png) — Dashboard `/` w stanie `degraded (503)` na mobile
- [15-dashboard-offline-mobile.png](./test-evidence/15-dashboard-offline-mobile.png) — Dashboard `/` w stanie `offline` na mobile
- [16-not-found-mobile.png](./test-evidence/16-not-found-mobile.png) — strona `404` na mobile

---

## 5. Sprzątanie środowiska i bazy danych

- **Konta testowe w PostgreSQL:** usunięto wszystkie rekordy `email LIKE 'qa-web-%'` (`deletedRows: 1` w każdym uruchomieniu). Weryfikacja końcowa: `users = { total: 1, qa_count: 0 }`.
- **Tymczasowe serwery:** zatrzymane po zakończeniu weryfikacji; `ss -tlnp` potwierdził, że porty `3100` i `4173` są wolne.
- **Czystość repozytorium:** skrypt weryfikacyjny był uruchamiany z katalogu scratch poza repozytorium; nie zmodyfikowano kodu produkcyjnego w `apps/`, `packages/` ani `e2e/`.

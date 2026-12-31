# Roadmapa projektu — Alert Cenowy (OLX & Vinted)

Mapa drogowa realizowana **krok po kroku**, z naciskiem na naukę i zrozumienie każdej decyzji architektonicznej przed napisaniem kodu.

---

- [x] **Etap 1: Setup środowiska, monorepo i inicjalizacja NestJS**
  - Dyskusja struktury monorepo (np. npm workspaces / pnpm / proste foldery `apps/` + `packages/`).
  - Inicjalizacja repozytorium Git, podstawowy `.gitignore` i konfiguracja środowiska.
  - Inicjalizacja czystej aplikacji NestJS, linter/formatter i pierwszy prosty endpoint (np. `/health`).
  - *Czego się nauczysz:* organizacja monorepo w TypeScript, architektura modułowa NestJS (Moduły, Kontrolery, Serwisy, Dependency Injection).

- [x] **Etap 2: Konfiguracja skilli, agentów i warsztatu testowego**
  - Zespół multi-agentowy w repozytorium (`.agents/plugins/alert-cenowy-team/`): `business-analyst`, `architect`, `senior-developer`, `backend-implementer`, `frontend-implementer`, `automation-tester`, `qa-engineer`, `code-reviewer` + Koordynator (`sdlc-coordinator`).
  - Podejście **OpenSpec** (`openspec/` + skill `openspec-workflow`), pętla review (max 3 cykle), bramka akceptacji po fazie planowania oraz `AGENTS.md`.
  - Warsztat testowy: **Jest** (unit w `packages/shared` i `apps/api` + coverage + Supertest API E2E) oraz **Playwright** (`e2e/` + Chromium + dowody QA w `test-evidence/`).
  - Konfiguracja **ESLint 9** (flat config, spójny z Prettierem) oraz wspólna bramka jakości `npm run guardrails`.
  - *Czego się nauczysz:* projektowanie workflow z agentami AI (SDD / OpenSpec) oraz budowanie testowalnej architektury (TDD / UT / API E2E / Playwright E2E).

- [x] **Etap 3: Setup bazy danych (PostgreSQL + Prisma)**
  - Konfiguracja bazy PostgreSQL (lokalnie lub w Dockerze).
  - Inicjalizacja Prisma ORM, pierwsze modele danych, migracje oraz `PrismaService` w NestJS.
  - *Czego się nauczysz:* modelowanie relacyjne, migracje bazy danych i praca z ORM w NestJS.

- [x] **Etap 4: Autentykacja — logowanie i tokeny JWT**
  - Rejestracja i logowanie użytkownika, bezpieczne hashowanie haseł (`argon2` / `bcrypt`).
  - Wydawanie i weryfikacja tokenów JWT (access / refresh), `AuthGuard` i własny dekorator `@CurrentUser()`.
  - *Czego się nauczysz:* bezpieczeństwo API, mechanizm JWT, Guardy i dekoratory w NestJS.

- [x] **Etap 4.5 (mini-etap): Dokumentacja Swagger (OpenAPI) i podpięcie MCP do DBeavera**
  - Konfiguracja **Swagger UI** (`@nestjs/swagger`, `/api/docs`) dla obecnych endpointów (`health`, `auth`) z obsługą `Bearer` JWT i testowaniem `HttpOnly` cookie z poziomu przeglądarki.
  - Konfiguracja i podpięcie **serwera MCP do DBeavera** (przeglądanie schematu i danych lokalnego PostgreSQL z poziomu narzędzi AI/DBeavera).
  - *Czego się nauczysz:* dokumentowanie REST API w OpenAPI/Swagger w NestJS oraz konfiguracja i praca z bazą przez MCP.

- [x] **Etap 4.6 (mini-etap): Wybór stosu i inicjalizacja aplikacji frontendowej (`apps/web/`)**
  - Dyskusja i wybór stosu technologicznego frontendu (React 19 + Vite + TypeScript, Tailwind CSS v4, React Router v8, TanStack Query, TanStack Form, `i18next` / `react-i18next`, Vitest + RTL + `jsdom`, Playwright E2E).
  - Inicjalizacja oddzielnej aplikacji frontendowej (`apps/web/`) w monorepo ze współdzieleniem typów z `@alert-cenowy/shared` (dualny build CJS+ESM), `apiClient` z *single-flight refresh* i `sessionEpoch`, `AuthProvider` w pamięci RAM, proxy `/api` w Vite, podpięciem do `npm run guardrails` oraz pełnym MVP ekranów (`/login`, `/register`, Dashboard `/` z `/api/auth/me`, statusem `/api/health` + `/ready`, placeholderem *Watchers* i `404`).
  - *Czego się nauczysz:* dobór stosu frontendowego pod potrzeby projektu, organizacja oddzielnego frontendu w monorepo i integracja z REST API (same-origin proxy + `HttpOnly` cookie + JWT).

- [x] **Etap 5: Kontekst użytkownika i konfiguracja alertów (Watchers)**
  - CRUD wyszukiwań przypisanych do zalogowanego użytkownika (fraza + cena min/max lub gotowy link OLX/Vinted + tekstowe wymagania dla AI + progi pewności i przełącznik zdjęć).
  - Walidacja danych wejściowych (DTO + `class-validator`).
  - *Czego się nauczysz:* izolacja danych per użytkownik (podejście multi-tenant), projektowanie REST API i walidacja DTO.

- [ ] **Etap 6: Połączenie z OLX**
  - Zdefiniowanie wspólnego interfejsu `MarketplaceAdapter` (wzorzec Adapter / Strategy).
  - Implementacja `OlxAdapter` (publiczne API OLX, parsowanie własnych linków wyszukiwania, obsługa błędów i limitów).
  - *Czego się nauczysz:* wzorzec Adapter, komunikacja HTTP/2 w Node.js, pisanie testów jednostkowych z mockami.

- [ ] **Etap 7: Połączenie z Vinted**
  - Implementacja `VintedAdapter` (katalog SSR + pobieranie pełnego opisu nowych ofert z JSON-LD).
  - Obsługa opcjonalnego cookie sesyjnego oraz grzeczne raportowanie blokad anty-botowych (bez obchodzenia CAPTCHA).
  - *Czego się nauczysz:* parsowanie HTML i JSON-LD, projektowanie odporności na częściowe awarie (`Promise.allSettled`).

- [ ] **Etap 8: Wyszukiwanie ofert, klasyfikacja AI (Gemini Decisions) i historia cen**
  - Orkiestrator sprawdzania ofert (`CheckerService`), deduplikacja ogłoszeń, historia cen i wykrywanie obniżek.
  - Integracja z `gemini-decision-2` (3 pytania `noul`, podział na kubełki: *Pasuje* / *Do sprawdzenia* / *Odrzucone*, tryb fallback bez klucza API).
  - *Decyzja architektoniczna użytkownika:* sprawdzanie pewności AI musi być wykonywane przez **odseparowanego agenta**, który nie zna drogi rozumowania agenta generującego opis/analizę; domyślnie klasyfikacja opiera się wyłącznie na opisie (analiza zdjęć wyłączona domyślnie).
  - Prosty frontend w Tailwind CSS do przeglądania wyników i ręcznego uruchamiania „Sprawdź”.
  - *Czego się nauczysz:* produkcyjna integracja z AI SDK, kontrola współbieżności i projektowanie pipeline'u przetwarzania danych.

- [ ] **Etap 8.5 (opcjonalny): Asystent Okazji (AgenticUI / AG-UI)**
  - Eksperymentalny panel boczny AI (protokół **AG-UI** + **CopilotKit** lub **Assistant-UI**) jako uzupełnienie głównego dashboardu po wdrożeniu ofert i klasyfikacji AI.
  - Tworzenie reguł `Watchers` z opisu w języku naturalnym z potwierdzeniem *Human-in-the-loop*, porównywanie ofert z kubełka *Pasuje* oraz szkicowanie pytań do sprzedawcy.
  - *Czego się nauczysz:* protokół AG-UI, streaming kroków agenta, *tool calls* oraz wzorce *Generative UI* i *Human-in-the-loop* w React.

- [ ] **Etap 9: Alerty cenowe i powiadomienia na telefon**
  - Harmonogram automatycznego sprawdzania (cron / kolejki zadań).
  - Wybór i wdrożenie kanału powiadomień po wcześniejszej dyskusji kosztów i wygody: **PWA (Web Push)**, **e-mail**, **SMS** (np. SNS / bramka SMS) lub **komunikator (Telegram / ntfy)**.
  - *Czego się nauczysz:* zadania w tle (background jobs), Web Push / PWA oraz wzorzec Notification Channel.

- [ ] **Etap 10: Wdrożenie na serwer domowy (Docker Compose)**
  - Konteneryzacja aplikacji (multi-stage `Dockerfile`, `docker-compose.yml`).
  - Zarządzanie zmiennymi środowiskowymi i strategia kopii zapasowych bazy danych.

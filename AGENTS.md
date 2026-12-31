# AGENTS.md — Reguły projektu Alert Cenowy (OLX & Vinted)

## 1. Cel i styl pracy

- Projekt powstaje **krok po kroku** zgodnie z [ROADMAP.md](./ROADMAP.md), z naciskiem na naukę i zrozumienie decyzji architektonicznych.
- Komunikacja na czacie, dokumentacja OpenSpec oraz teksty UI dla użytkownika (`apps/web/src/i18n/locales/pl.json`) prowadzimy **po polsku**; kod, **wszystkie komentarze w kodzie źródłowym** (`//`, `/* */`, JSDoc), identyfikatory, nazwy plików oraz **wszystkie opisy i dokumentacja Swagger / OpenAPI** (tytuły, tagi, `@ApiOperation`, `@ApiProperty`, opisy odpowiedzi, nagłówków i schematów) muszą być wyłącznie **po angielsku**.
- Każda większa zmiana funkcjonalna przechodzi przez proces **OpenSpec** w `openspec/changes/<change-name>/`.

## 2. Architektura docelowa

- **Backend:** **modularny monolit** w NestJS (`apps/api/src/modules/<domena>/`).
  - Jasne granice modułów, brak zależności cyklicznych, komunikacja przez jawnie eksportowane serwisy/porty.
- **Frontend:** oddzielna aplikacja (`apps/web/`, planowana — Tailwind CSS, TypeScript), rozmawiająca z API wyłącznie przez REST.
- **Wspólne kontrakty:** `packages/shared/` (`@alert-cenowy/shared`).

## 3. Zespół multi-agentowy i workflow SDLC

Zespół jest zdefiniowany w pluginie projektowym `.agents/plugins/alert-cenowy-team/`.
Główny agent pełni rolę **Koordynatora** (kierując się skillem `sdlc-coordinator`):

1. **Planowanie OpenSpec:** `business-analyst` -> `architect` -> `senior-developer`.
2. **Bramka akceptacji użytkownika (STOP):** zawsze zatrzymaj się i pokaż plan (`proposal.md`, `design.md`, `tasks.md`) przed startem implementacji.
3. **Implementacja + UT:** `backend-implementer` oraz `frontend-implementer`.
4. **Testy E2E + QA:** `automation-tester` (Jest/Supertest + Playwright) oraz `qa-engineer` (przeglądarka `localhost`, screenshoty do `openspec/changes/<change-name>/test-evidence/`, raport `qa-report.md`).
5. **Pętla Code Review (max 3 cykle):** `code-reviewer` (read-only) — pytania kierowane jako `[QUESTION -> business-analyst]` lub `[QUESTION -> architect]`, uwagi do kodu trafiają do `senior-developer` -> implementator -> ponowne testy. Po 3 cyklach bez `APPROVED` zatrzymaj się i eskaluj do użytkownika.
6. **Końcowe Guardrails:** pełne `npm run guardrails` musi przejść na zielono.

## 4. Jakość, bezpieczeństwo i konwencje

- TypeScript w trybie `strict`, spójne formatowanie Prettier i czysty ESLint 9 (`npm run lint`).
- **Bezpieczeństwo:** zero sekretów/kluczy w repozytorium, walidacja danych wejściowych, izolacja danych per użytkownik (multi-tenant).
- **Anty-boty:** nigdy nie obchodzimy CAPTCHA ani blokad OLX/Vinted — raportujemy je grzecznie, w testach używamy mocków.
- **Git:** nie wykonuj `git commit` ani `git push` bez wyraźnej prośby/zgody użytkownika.

## 5. Środowisko uruchomieniowe

Node `v24.24.0` i npm `11.21.3` są zainstalowane przez NVM. Jeśli `node`/`npm` nie ma w `PATH`, poprzedź komendy:

```bash
export PATH="/home/adam/.nvm/versions/node/v24.24.0/bin:$PATH"
```

Główna komenda weryfikacyjna: `npm run guardrails` (`lint` + `format:check` + `audit` + `build` + `test:unit` + `test:e2e`).

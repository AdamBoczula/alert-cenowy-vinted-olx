# Code Review: `add-web-frontend`

Historia przeglądów kodu i decyzji architektonicznych dla zmiany **Etap 4.6** (`apps/web/`).

---

## Cykl 1/3

- **Data:** 2026-12-30
- **Reviewer:** `code-reviewer` (read-only)
- **Werdykt:** `CHANGES_REQUESTED`
- **Status bramki:** otwarte `1 × MAJOR`, `5 × MINOR` (przypisane do `frontend-implementer`), `2 × NIT` (nieblokujące, poza zakresem tego cyklu)

### Pytania i odpowiedzi architektoniczne

- **`[QUESTION -> architect]`**
  W `apps/web/package.json` zainstalowano `react-router@^8.5.5`, podczas gdy dokumentacja OpenSpec (`proposal.md`, `specs/web/spec.md`, `design.md`, `tasks.md`) odwołuje się do React Router v7. Czy pozostać przy `react-router@^8.5.5` i zaktualizować dokumentację, czy wykonać downgrade do v7?

- **`[ANSWER -> architect]`**
  **Zostajemy przy `react-router@^8.5.5`** — **zero zmian w `apps/web/package.json`**. Wymagania `engines` (`node >=22.22.0`) i `peerDependencies` (`react`/`react-dom >=19.2.7`) są spełnione przez środowisko projektu (Node `v24.24.0`, React `^19.3.1`), aplikacja korzysta wyłącznie ze stabilnego deklaratywnego API SPA (`BrowserRouter`, `Routes`, `Route`, `Navigate`, `Outlet`, `Link`, `useNavigate`, `MemoryRouter` — bez niestabilnych flag RSC), a build, `npm audit`, testy jednostkowe/E2E i QA przechodzą na zielono. Zaktualizowano `proposal.md`, `design.md`, `specs/web/spec.md` oraz zadanie `F1` w `tasks.md` na **React Router v8**. *(Na Etap 10 — Docker/CI — obraz bazowy musi używać Node `>=22.22.0`, docelowo `node:24-alpine`.)*

### Rejestr uwag z cyklu 1/3

| ID | Poziom | Plik(i) | Opis uwagi | Właściciel / decyzja | Zadanie |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `CR1-01` | `MAJOR` | `apps/web/src/lib/api/apiClient.ts`, `apps/web/src/lib/api/apiClient.test.ts` | W obsłudze `401` brakuje sprawdzenia `requestEpoch !== sessionEpoch` **przed** sprawdzeniem `latestToken !== requestToken` oraz przed `refreshSession`. Gdy żądanie `Q1` Użytkownika A (epoka `E1`) dostanie `401`, a w locie nastąpi `logout` + `login` Użytkownika B (epoka `E2`, nowy `accessToken`), `Q1` może zostać ponowione z tokenem Użytkownika B (ryzyko wycieku/naruszenia izolacji multi-tenant). | `frontend-implementer` | `R1-1` |
| `CR1-02` | `MINOR` | `apps/web/src/lib/api/apiClient.ts`, `apps/web/src/lib/api/apiClient.test.ts` | W `refreshSession` brakuje lekkiej walidacji kształtu odpowiedzi `200 OK` (type guard `isAuthResponse(body)`) przed wywołaniem `onSessionRefreshed` — w razie nieoczekiwanego payloadu z proxy/API aplikacja powinna rzucić bezpieczny błąd zamiast zanieczyszczać stan sesji. | `frontend-implementer` | `R1-2` |
| `CR1-03` | `MINOR` | `apps/web/src/components/ui/Input.tsx`, testy komponentu | Przy jednoczesnym `hint` i `error` atrybut `aria-describedby` wskazuje na wiszące `hintId` (element `<p id={hintId}>` nie jest renderowany przy `error`), a sam `<input>` nie ma jawnych klas `focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600` (`A11Y-02`). | `frontend-implementer` | `R1-3` |
| `CR1-04` | `MINOR` (`UX-01`) | `apps/web/src/features/health/HealthStatusCard.tsx`, `apps/web/src/features/health/HealthStatusCard.test.tsx` | W stanie `offline` po wcześniejszym udanym pobraniu (`ok`) karta nadal wyświetla stare wartości `Czas działania API` i `Ostatnie sprawdzenie` z `healthQuery.data` zamiast `—`. | `frontend-implementer` | `R1-4` |
| `CR1-05` | `MINOR` | `apps/web/src/features/auth/AuthContext.tsx`, `apps/web/src/features/auth/authApi.ts` | Ostrzeżenia `react-refresh/only-export-components` przy wspólnym eksporcie `AuthProvider` i `useAuth` / kontekstu z jednego pliku oraz martwy kod (nieużywane funkcje) w `authApi.ts`. | `frontend-implementer` | `R1-5` |
| `CR1-06` | `MINOR` (`A11Y-02`) | `apps/web/src/features/auth/LoginPage.tsx`, `apps/web/src/features/auth/RegisterPage.tsx` | Zbyt mały touch target na inline linkach nawigacyjnych na urządzeniach mobilnych — dodać `inline-block py-1`. | `frontend-implementer` | `R1-6` |
| `CR1-07` | `NIT` | `apps/web/tsconfig.app.json` | Globalne typy testowe w `tsconfig.app.json` (nieblokujące — można wydzielić później). | poza zakresem tego cyklu (odroczone) | — |
| `CR1-08` | `NIT` | `e2e/web.spec.ts` | Cichy fallback `DATABASE_URL` w `e2e/web.spec.ts` (nieblokujące — poza zakresem poprawek FE). | poza zakresem tego cyklu (odroczone) | — |

### Następne kroki

1. `frontend-implementer` realizuje zadania naprawcze `R1-1`..`R1-6` z sekcji `## 7. Poprawki — cykl review 1/3` w [tasks.md](./tasks.md) (bez zmian w `apps/api/` ani `apps/web/package.json`).
2. Po wdrożeniu poprawek: ponowna weryfikacja `npm run build:web && npm run test:web && npm run lint && npm run format:check` oraz ponowny przegląd `code-reviewer` (cykl `2/3`).

---

## Cykl 2/3 — 2026-12-30

- **Werdykt:** `APPROVED`
- **Recenzent:** `code-reviewer` (read-only)
- **Weryfikacja poprawek z cyklu 1/3 (`R1-1`–`R1-7`):**
  - `R1-1` (`MAJOR`, `CR1-01`): **PASS** — `requestEpoch !== sessionEpoch` na początku obsługi `401` w `apiClient.ts` + test izolacji multi-tenant w `apiClient.test.ts`.
  - `R1-2` (`MINOR`, `CR1-02`): **PASS** — type guard `isAuthResponse(body)` przed `onSessionRefreshed` w `refreshSession` + test dla niepoprawnego `200 OK`.
  - `R1-3` (`MINOR`, `CR1-03`, `A11Y-02`): **PASS** — `hint` renderowany także przy `error` (brak wiszącego `hintId` w `aria-describedby`), jawne klasy `focus-visible` w `Input.tsx` + `Input.test.tsx`.
  - `R1-4` (`MINOR`, `CR1-04`, `UX-01`): **PASS** — `—` w stanie `offline` dla `Czas działania API` i `Ostatnie sprawdzenie` + test `ok -> offline` w `HealthStatusCard.test.tsx`.
  - `R1-5` (`MINOR`, `CR1-05`): **PASS** — wydzielenie `authContext.ts` i `useAuth.ts`, sparametryzowane i używane funkcje w `authApi.ts` (`npm run lint`: `0 errors, 0 warnings`).
  - `R1-6` (`MINOR`, `CR1-06`, `A11Y-02`): **PASS** — `inline-block py-1` na linkach nawigacyjnych w `LoginPage.tsx` i `RegisterPage.tsx`.
  - Spójność dokumentacji: `proposal.md`, `specs/web/spec.md`, `design.md` i `tasks.md` konsekwentnie wskazują **React Router v8** (`^8.5.5`).
- **Nieblokujące `NIT` na przyszłość (poza zakresem cyklu):**
  - Para nazw plików różniąca się wyłącznie wielkością liter (`AuthContext.tsx` vs `authContext.ts`) — na Linuxie działa poprawnie, na case-insensitive macOS/Windows warto w przyszłości rozważyć przemianowanie `AuthContext.tsx` → `AuthProvider.tsx`.
  - Wcześniejsze odroczone uwagi: `CR1-07` (`tsconfig.app.json`) oraz `CR1-08` (`DATABASE_URL` w `e2e/web.spec.ts`).

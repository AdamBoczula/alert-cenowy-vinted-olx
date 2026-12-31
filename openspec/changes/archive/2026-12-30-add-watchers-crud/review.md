# Code Review: Etap 5 — Watchers (`add-watchers-crud`)

- **Zmiana OpenSpec:** `add-watchers-crud`
- **Etap roadmapy:** Etap 5 — Kontekst użytkownika i konfiguracja alertów (Watchers)
- **Prowadzący plan poprawek:** `senior-developer`
- **Źródło uwag:** `code-reviewer` (read-only)

---

## Cykl review 1/3

- **Werdykt:** `CHANGES_REQUESTED`
- **Podsumowanie uwag:** `1 MAJOR`, `6 MINOR`, `3 SUGGESTION`
- **Pytania do `business-analyst` / `architect`:** brak
- **Decyzja o zakresie cyklu 1/3:** realizujemy **wszystkie `MAJOR`**, **wszystkie `MINOR`** oraz szybkie poprawki **`SUGGESTION` #8, #9, #10**.

### Mocne strony

- Czysta architektura modularnego monolitu (`apps/api/src/modules/watchers/`) z jawnym mapowaniem odpowiedzi i brakiem ujawniania `userId` w DTO/schematach OpenAPI.
- Konsekwentna izolacja danych per użytkownik (multi-tenant): `findFirst`/`update`/`deleteMany` zawsze z warunkiem `userId`, `404 Not Found` dla cudzych zasobów oraz mapowanie `P2025 -> 404`.
- Wspólne stałe, typy i walidator `isValidWatcherSearchUrl` w `@alert-cenowy/shared` (bez zależności od Node/DOM), współdzielone przez backend i frontend.
- Bezpieczna obsługa formularza i linków na frontendzie: brak optymistycznego przełączania `isActive`, jawne `null` przy przełączaniu trybu w `PATCH`, bezpieczny render `<a target="_blank" rel="noopener noreferrer">` wyłącznie dla zwalidowanego URL oraz brak natywnych `window.confirm`/`window.alert`.
- Dobre pokrycie testowe (unit, API E2E, Swagger E2E, Playwright E2E) oraz rzetelny raport QA z dowodami.

### Lista uwag i przypisanie właścicieli

| # | Priorytet | Obszar / Pliki | Opis uwagi | Właściciel | Zadanie w `tasks.md` | Decyzja (cykl 1/3) |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `MAJOR` | `apps/api/src/modules/watchers/watchers.controller.ts`, `dto/create-watcher.dto.ts`, `dto/watcher-response.dto.ts`, `dto/update-watcher.dto.ts`, `apps/api/test/watchers.e2e-spec.ts` | Przykłady Swagger/OpenAPI dla `CreateWatcherDto` i `WatcherResponseDto` mieszają jednocześnie `query`/`minPrice`/`maxPrice` z `searchUrl`, więc domyślny przykład `POST /api/watchers` nie przechodzi walidacji domenowej. Brak jawnego `@ApiBody` z poprawnymi wariantami `keywordMode` i `searchUrlMode` oraz brak testu E2E wysyłającego przykłady Swaggera przez HTTP. | `backend-implementer`, `automation-tester` | `RV1-BE-01`, `RV1-QA-01` | **Realizujemy** |
| 2 | `MINOR` | `apps/web/src/lib/api/apiError.ts`, `apiError.test.ts` | Brak mapowania błędu `searchurl must be longer than or equal to` na polski komunikat walidacji (wpada w ogólny fallback `badRequest`). | `frontend-implementer` | `RV1-FE-01`, `RV1-FE-07` | **Realizujemy** |
| 3 | `MINOR` | `apps/web/src/features/watchers/WatcherFilters.tsx` | Przycisk „Wyczyść filtry” używa `Button variant="ghost"` z nadpisaną kolidującą klasą `text-blue-700 hover:bg-blue-50` (konflikt kolorów z bazowym `text-slate-700 hover:bg-slate-100`). | `frontend-implementer` | `RV1-FE-02` | **Realizujemy** |
| 4 | `MINOR` | `apps/web/src/features/watchers/WatchersSection.tsx` | `WatcherFilters` otrzymuje `disabled={watchersQuery.isPending}`, co blokuje `<select>` i zrywa fokus użytkownika podczas przeładowywania listy po zmianie filtra. | `frontend-implementer` | `RV1-FE-03` | **Realizujemy** |
| 5 | `MINOR` | `apps/web/src/features/watchers/WatcherFormDialog.tsx`, `DeleteWatcherDialog.tsx` | Modale obsługują `Escape` i przywracanie fokusu, ale brakuje *focus trap* (`Tab` / `Shift+Tab` może uciec z `aria-modal="true"` do tła). | `frontend-implementer` | `RV1-FE-04`, `RV1-FE-07` | **Realizujemy** |
| 6 | `MINOR` | `apps/web/src/features/watchers/WatchersSection.tsx` | Brak guarda `if (deleteMutation.isPending) return;` w `handleConfirmDelete` (dodatkowe zabezpieczenie przed podwójnym wywołaniem mutacji `DELETE`). | `frontend-implementer` | `RV1-FE-05` | **Realizujemy** |
| 7 | `MINOR` | `apps/api/src/modules/watchers/dto/create-watcher.dto.ts`, `update-watcher.dto.ts` | Duplikacja helperów `isDefined`, `trimString`, `normalizeOptionalText` między oboma plikami DTO. | `backend-implementer` | `RV1-BE-02` | **Realizujemy** |
| 8 | `SUGGESTION` | `apps/web/src/components/ui/Button.tsx`, `DeleteWatcherDialog.tsx` | `DeleteWatcherDialog` ręcznie powiela klasy CSS przycisku „Anuluj”, ponieważ `Button` nie przyjmuje `ref`. Dodanie opcjonalnego `ref?: Ref<HTMLButtonElement>` pozwoli użyć `<Button ref={cancelButtonRef} variant="secondary">`. | `frontend-implementer` | `RV1-FE-04` | **Realizujemy** (szybka poprawka razem z #5) |
| 9 | `SUGGESTION` | `apps/web/src/i18n/locales/pl.json`, `apps/web/src/features/watchers/WatcherCard.tsx` | Wygładzenie copy (powtórzone słowo „domyślnie” w `aiSectionDescription`/`aiAnalyzeImagesHint`, ewentualna aktualizacja słów „nadchodzących/przyszłych” w `dashboard.subtitle`/`auth.register.subtitle` bez psucia istniejących testów) oraz formatowanie separatora tysięcy dla cen w `WatcherCard.tsx` przez `Intl.NumberFormat('pl-PL')`. | `frontend-implementer` | `RV1-FE-06` | **Realizujemy** |
| 10 | `SUGGESTION` | `apps/web/src/features/watchers/WatchersSection.spec.tsx`, testy *focus trap* i `apiError.test.ts` | Brak testu błędu operacji `DELETE` w `WatchersSection.spec.tsx` (dialog pozostaje otwarty z `role="alert"`, karta nie znika) oraz uzupełnienie testów dla *focus trap* i nowego mapowania w `apiError`. | `frontend-implementer` | `RV1-FE-07` | **Realizujemy** |

### Następny krok

1. Realizacja zadań `RV1-BE-01`–`RV1-BE-02` (`backend-implementer`), `RV1-FE-01`–`RV1-FE-07` (`frontend-implementer`) oraz `RV1-QA-01` (`automation-tester`).
2. Uruchomienie testów dla zmienionych obszarów (`RV1-VER-01`).
3. Przekazanie zmian do **Cyklu review 2/3** (`code-reviewer`).


---

## Cykl review 2/3 — **`APPROVED`**

**Data:** 2026-12-30 | **Recenzent:** `code-reviewer` (read-only) | **Werdykt:** **`APPROVED`**

### Zamknięcie uwag z Cyklu 1/3
- `RV1-BE-01` (`MAJOR` #1): ✅ Zamknięte (`@ApiBody` z rozłącznymi przykładami `keywordMode`/`searchUrlMode` dla `POST` i `toggleActive`/`switchToSearchUrlMode` dla `PATCH`; `searchUrl: { example: null }` w `CreateWatcherDto` i `WatcherResponseDto`).
- `RV1-BE-02` (`MINOR` #7): ✅ Zamknięte (`watcher-dto.helpers.ts`).
- `RV1-FE-01` (`MINOR` #2): ✅ Zamknięte (mapowanie `searchurl must be longer than or equal to` w `apiError.ts` + test).
- `RV1-FE-02` (`MINOR` #3): ✅ Zamknięte (`<Button variant="secondary">` w `WatcherFilters.tsx`).
- `RV1-FE-03` (`MINOR` #4): ✅ Zamknięte (usunięty `disabled={watchersQuery.isPending}`).
- `RV1-FE-04` (`MINOR` #5 + `SUGGESTION` #8): ✅ Zamknięte (`useDialogFocusTrap.ts`, `ref` w `Button.tsx`).
- `RV1-FE-05` (`MINOR` #6): ✅ Zamknięte (guard `if (deleteMutation.isPending) return;`).
- `RV1-FE-06` (`SUGGESTION` #9): ✅ Zamknięte (copy w `pl.json`, `Intl.NumberFormat('pl-PL')` w `WatcherCard.tsx`).
- `RV1-FE-07` (`SUGGESTION` #10): ⚠️ Częściowo (nieblokujące `MINOR`: dodany test błędu `DELETE`, `minLength` i *focus trap*; opcjonalnie do dopisania w przyszłości asercje `toBeEnabled()` dla filtrów w `isPending` i pojedynczego wywołania `DELETE` przy podwójnym kliknięciu).
- `RV1-QA-01` (`MAJOR` #1): ✅ Zamknięte (Swagger E2E wysyła przykłady `POST`/`PATCH` przez HTTP i sprawdza `201`/`200` oraz brak konfliktu pól).

### Pozostałe nieblokujące uwagi (do rozważenia w kolejnych etapach)
- **NIT:** `useDialogFocusTrap.ts` — przechowywać `onClose` w `useRef` (analogicznie do `isBusyRef`).
- **NIT:** `useDialogFocusTrap.ts` — opcjonalnie odfiltrować `[hidden], [aria-hidden="true"]` w `getFocusableElements` przy przyszłym reużyciu hooka.
- **MINOR (testy):** `WatchersSection.spec.tsx` — opcjonalnie dopisać asercje `toBeEnabled()` podczas `isPending` i `toHaveBeenCalledTimes(1)` przy podwójnym kliknięciu usuwania.

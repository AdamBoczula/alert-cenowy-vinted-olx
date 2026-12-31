# Proposal: Etap 5 — Kontekst użytkownika i konfiguracja alertów (Watchers)

- **Nazwa zmiany:** `add-watchers-crud`
- **Etap roadmapy:** Etap 5 — Kontekst użytkownika i konfiguracja alertów (Watchers)
- **Status:** Archived (2026-12-30)
- **Autor:** `business-analyst`

## 1. Problem i cel biznesowy

Po zakończeniu fundamentów bazy danych (Etap 3), autentykacji JWT + `HttpOnly` refresh cookie (Etap 4), dokumentacji OpenAPI/Swagger (Etap 4.5) oraz aplikacji SPA w `apps/web/` (Etap 4.6) zalogowany użytkownik widzi jedynie Dashboard z profilem, kartą statusu API/DB oraz placeholderem `WatchersPlaceholder.tsx`.

Nie istnieje jeszcze możliwość konfigurowania i zarządzania własnymi regułami monitorowania ogłoszeń (`Watchers`). Bez tego modułu kolejne etapy (adaptery OLX/Vinted w Etapach 6–7, klasyfikacja AI w Etapie 8 oraz harmonogram i powiadomienia w Etapie 9) nie mają źródła konfiguracji użytkownika.

**Cel Etapu 5:** dostarczyć kompletny, bezpieczny (multi-tenant) moduł CRUD dla alertów cenowych (`Watchers`) w backendzie NestJS, rozszerzyć model bazy danych `Watcher` o konfigurację przyszłej klasyfikacji AI, udostępnić wspólne kontrakty walidacyjne w `@alert-cenowy/shared`, udokumentować API w Swagger/OpenAPI oraz zastąpić placeholder w `apps/web/` w pełni funkcjonalnym interfejsem zarządzania alertami.

## 2. Zakres zmian (*In scope*)

1. **Backend — moduł `watchers` (`apps/api/src/modules/watchers/`):**
   - Pełny REST API CRUD pod `/api/watchers`:
     - `POST /api/watchers` — utworzenie alertu,
     - `GET /api/watchers` — lista alertów zalogowanego użytkownika (z opcjonalnym filtrowaniem `platform`, `isActive`),
     - `GET /api/watchers/:id` — szczegóły pojedynczego alertu,
     - `PATCH /api/watchers/:id` — częściowa edycja alertu (w tym szybkie włączanie/wyłączanie `isActive`),
     - `DELETE /api/watchers/:id` — trwałe usunięcie alertu.
   - Ochrona wszystkich endpointów przez `JwtAuthGuard` i pobieranie tożsamości wyłącznie z `@CurrentUser()` (ścisła izolacja danych per użytkownik).
   - Ścisła walidacja danych wejściowych (`DTO` + `class-validator` + globalny `ValidationPipe` z `whitelist: true` i `forbidNonWhitelisted: true`) oraz reguł między-polowych (tryb wyszukiwania `query` vs `searchUrl`, `minPrice <= maxPrice`, walidacja domeny `searchUrl` względem `platform`, `aiReviewThreshold <= aiMatchThreshold`) — również dla stanu wynikowego przy operacji `PATCH`.
   - Dokumentacja Swagger / OpenAPI pod tagiem `watchers` (wszystkie opisy, `@ApiOperation`, `@ApiProperty`, odpowiedzi i schematy w języku **angielskim**, zgodnie z `AGENTS.md`).
2. **Baza danych (PostgreSQL + Prisma):**
   - Nowa migracja Prisma rozszerzająca istniejący model `Watcher` o pola konfiguracji AI przygotowane pod Etap 8:
     - tekstowe wymagania użytkownika dla AI (`aiRequirements`),
     - próg pewności dla kubełka *Pasuje* (`aiMatchThreshold`),
     - próg pewności dla kubełka *Do sprawdzenia* (`aiReviewThreshold`),
     - przełącznik analizy zdjęć (`aiAnalyzeImages`).
   - Nadal **bez** modeli `Listing` i `PriceHistory` (Etap 8).
3. **Wspólne kontrakty (`packages/shared/`):**
   - Typy DTO/odpowiedzi (np. `Watcher`, `CreateWatcherRequest`, `UpdateWatcherRequest`, `WatchersFilterParams`),
   - Stałe walidacyjne i wartości domyślne (limity długości, zakresy cen i progów pewności AI, dozwolone hosty `OLX`/`VINTED`),
   - Wspólne funkcje pomocnicze walidacji (np. rozpoznawanie/weryfikacja domeny `searchUrl` względem `platform`), współdzielone między API i frontendem bez duplikacji reguł.
4. **Frontend (`apps/web/`):**
   - Zastąpienie `apps/web/src/features/dashboard/WatchersPlaceholder.tsx` realnym modułem zarządzania alertami w języku polskim (`i18next`).
   - Lista alertów, filtrowanie (platforma / status aktywności), stan pusty (empty state), stany ładowania i błędów, tworzenie alertu, edycja, szybki przełącznik aktywności (`isActive`), usuwanie z dialogiem potwierdzenia.
   - Walidacja formularza po stronie klienta spójna z `@alert-cenowy/shared`, dostępność (a11y) i responsywność (RWD).
5. **Testy i bramka jakości:**
   - Testy jednostkowe (`packages/shared`, `apps/api`, `apps/web`), testy API E2E (Supertest — w tym testy izolacji multi-tenant między dwoma użytkownikami) oraz testy Playwright E2E w Chromium.
   - Przejście pełnego `npm run guardrails`.

## 3. Poza zakresem (*Out of scope*)

- Adaptery i pobieranie ogłoszeń z OLX (`OlxAdapter`, Etap 6) oraz Vinted (`VintedAdapter`, Etap 7).
- Weryfikacja na żywo, czy wklejony `searchUrl` faktycznie zwraca ogłoszenia na serwerach OLX/Vinted (w Etapie 5 walidujemy wyłącznie składnię, protokół `https://` i zgodność domeny z wybraną platformą — bez wysyłania żądań HTTP do serwisów zewnętrznych).
- Modele bazodanowe `Listing` i `PriceHistory`, orkiestrator sprawdzania ofert (`CheckerService`) oraz faktyczne wywołania `gemini-decision-2` (Etap 8).
- Asystent Okazji / AG-UI (Etap 8.5).
- Harmonogram automatycznego sprawdzania (cron/kolejki) i wysyłka powiadomień (Etap 9).
- Konteneryzacja produkcyjna całej aplikacji (Etap 10).

## 4. Wpływ na użytkowników, bezpieczeństwo i dane

- **Izolacja multi-tenant:** użytkownik może przeglądać, modyfikować i usuwać wyłącznie własne rekordy `Watcher`. Właściciel jest zawsze przypisywany po stronie serwera z `userId` w zweryfikowanym tokenie JWT (`@CurrentUser()`). Próba dostępu do cudzego `Watcher` zwraca `404 Not Found` (identycznie jak dla nieistniejącego ID), aby uniemożliwić wykrywanie istnienia cudzych zasobów (*IDOR / resource enumeration*).
- **Bezpieczeństwo URL (`searchUrl`):** akceptowany jest wyłącznie protokół `https://`, bez osadzonych danych logowania (`user:pass@`) oraz wyłącznie dla ścisłej listy dozwolonych hostów wybranej platformy (`OLX`: `olx.pl`, `www.olx.pl`; `VINTED`: `vinted.pl`, `www.vinted.pl`). Zapobiega to zapisaniu złośliwych schematów (`javascript:`, `http://`, `file://`), domen podszywających się (`olx.pl.evil.com`, `notolx.pl`) i przyszłym zagrożeniom SSRF w Etapach 6–7.
- **Brak sekretów i brak obchodzenia zabezpieczeń anty-botowych:** Etap 5 nie komunikuje się z zewnętrznymi serwisami OLX/Vinted ani z API Gemini — nie wprowadza żadnych sekretów AI ani obejść CAPTCHA.
- **Integralność danych i migracja:** nowa migracja jest addytywna względem istniejącej tabeli `watchers`. Dla ewentualnych istniejących rekordów `Watcher` nowe kolumny otrzymują bezpieczne wartości domyślne (`ai_requirements = NULL`, `ai_match_threshold = 75`, `ai_review_threshold = 45`, `ai_analyze_images = false`).
- **Prywatny cache w przeglądarce:** zapytania listy alertów w TanStack Query są izolowane per użytkownik i czyszczone przy wylogowaniu oraz przełączeniu konta.

## 5. Dotknięte domeny (`specs/`)

- `specs/watchers/spec.md` — nowa domena (REST API CRUD, reguły biznesowe, walidacja, izolacja multi-tenant, dokumentacja Swagger tag `watchers`).
- `specs/database/spec.md` — delta specyfikacji bazy danych (rozszerzenie modelu `Watcher` o konfigurację AI).
- `specs/web/spec.md` — delta specyfikacji aplikacji webowej (`MODIFIED` dla `REQ-WEB-10` i nowe wymagania dla modułu Watchers CRUD).

## 6. Zatwierdzone decyzje użytkownika

Wszystkie 6 rekomendacji zostało zaakceptowanych przez użytkownika przed startem Fazy 2:

1. **Progi pewności AI — skala i wartości domyślne:** liczby całkowite `0–100` (`aiMatchThreshold = 75` dla *Pasuje*, `aiReviewThreshold = 45` dla *Do sprawdzenia*, z warunkiem `aiReviewThreshold <= aiMatchThreshold`). **Uwaga architektoniczna na Etap 8:** sprawdzenie pewności AI musi być wykonywane przez **odseparowanego agenta**, który nie zna drogi rozumowania agenta produkującego opis/analizę.
2. **Analiza zdjęć (`aiAnalyzeImages`):** domyślnie **`false`** — zdjęcia są nieistotne, klasyfikacja domyślnie opiera się wyłącznie na opisie ogłoszenia.
3. **Ceny `minPrice` / `maxPrice` w trybie gotowego linku (`searchUrl`):** zabronione (`null` / `400 Bad Request`).
4. **Dozwolone domeny regionalne:** wyłącznie polskie hosty (`olx.pl`, `www.olx.pl` oraz `vinted.pl`, `www.vinted.pl`).
5. **Umiejscowienie modułu Watchers w `apps/web/`:** bezpośrednio w Dashboardzie `/` (w miejscu `WatchersPlaceholder.tsx`), **bez** osobnej trasy `/watchers`.
6. **Limit liczby alertów na użytkownika:** brak sztucznego limitu w Etapie 5.

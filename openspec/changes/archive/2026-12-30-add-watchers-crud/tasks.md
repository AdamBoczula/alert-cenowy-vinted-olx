# Tasks: Etap 5 — Kontekst użytkownika i konfiguracja alertów (Watchers)

- **Nazwa zmiany:** `add-watchers-crud`
- **Etap roadmapy:** Etap 5 — Kontekst użytkownika i konfiguracja alertów (Watchers)
- **Status:** Archived (2026-12-30)
- **Autor:** `senior-developer`
- **Dokumenty źródłowe:** [proposal.md](./proposal.md), [design.md](./design.md), [specs/watchers/spec.md](./specs/watchers/spec.md), [specs/database/spec.md](./specs/database/spec.md), [specs/web/spec.md](./specs/web/spec.md)

> **Bramka akceptacji:** plan oraz 6 decyzji z sekcji 6 `proposal.md` / sekcji 7 `design.md` zostały zaakceptowane przez użytkownika (z uwagą na Etap 8: weryfikacja pewności AI przez odseparowanego agenta bez znajomości drogi rozumowania twórcy opisu; domyślnie tylko opis — `aiAnalyzeImages = false`).
>
> **Konwencja środowiskowa:** jeśli `node`/`npm` nie są w `PATH`, poprzedź komendy `export PATH="/home/adam/.nvm/versions/node/v24.24.0/bin:$PATH"`. Wszystkie opisy Swagger/OpenAPI oraz kod pozostają po **angielsku**; UI (`pl.json`) i dokumentacja OpenSpec po **polsku**.

---

## Kolejność realizacji i równoległość

```mermaid
flowchart LR
  SH["1. Shared\n(SH-01..SH-04)"] --> BE["3. Backend + Swagger + UT\n(BE-01..BE-10)"]
  DB["2. Database & Prisma\n(DB-01..DB-04)"] --> BE
  SH --> FE["4. Frontend + UT\n(FE-01..FE-12)"]
  BE --> QA["5. Testy E2E & QA\n(QA-01..QA-05)"]
  FE --> QA
  QA --> GR["6. Code Review & Guardrails\n(GR-01..GR-03)"]
```

- **Start:** sekcję **1. Shared** (`SH-01`–`SH-04`) oraz **2. Database & Prisma** (`DB-01`–`DB-04`) można wykonać **równolegle** (nie zależą od siebie).
- **Po `SH-04`:** można uruchomić **4. Frontend** (`FE-01`–`FE-12`) równolegle z **3. Backend** (`BE-01`–`BE-10`) — frontend korzysta z kontraktów `@alert-cenowy/shared` i mockuje `fetch`/`apiClient` w testach Vitest.
- **Po `SH-04` i `DB-04`:** można zrealizować **3. Backend** (`BE-01`–`BE-10`) bez czekania na frontend.
- **Po `BE-10`:** można uruchomić API E2E (`QA-01`, `QA-02`) jeszcze w trakcie kończenia frontendu.
- **Po `BE-10` i `FE-12`:** Playwright E2E (`QA-03`), ręczne QA z `test-evidence/` (`QA-04`, `QA-05`), a następnie pętla review i pełne `npm run guardrails` (`GR-01`–`GR-03`).

---

## 1. Shared (`packages/shared`)

- [x] **SH-01** Utworzyć `packages/shared/src/watchers.ts` ze stałymi walidacyjnymi (`WATCHER_NAME_MIN_LENGTH = 1`, `WATCHER_NAME_MAX_LENGTH = 120`, `WATCHER_QUERY_MIN_LENGTH = 2`, `WATCHER_QUERY_MAX_LENGTH = 200`, `WATCHER_SEARCH_URL_MAX_LENGTH = 2048`, `WATCHER_PRICE_MIN = 0`, `WATCHER_PRICE_MAX = 10_000_000`, `WATCHER_AI_REQUIREMENTS_MAX_LENGTH = 2000`, `WATCHER_AI_THRESHOLD_MIN = 0`, `WATCHER_AI_THRESHOLD_MAX = 100`), wartościami domyślnymi (`75`, `45`, `false`, `true`), allowlistą hostów `WATCHER_ALLOWED_SEARCH_HOSTS` (`olx.pl`/`www.olx.pl`, `vinted.pl`/`www.vinted.pl`), przykładami `WATCHER_SEARCH_URL_EXAMPLES`, typami (`WatcherSearchMode`, `Watcher`, `CreateWatcherRequest`, `UpdateWatcherRequest`, `WatchersFilterParams`) oraz helperami `isValidWatcherSearchUrl(rawUrl, platform)` (protokół `https:`, brak `username`/`password`, dokładne dopasowanie `hostname` lowercase, brak niestandardowego portu, brak znaków kontrolnych) i `getWatcherSearchMode(watcher)`. Użyć **wyłącznie** `import type { Platform } from './index.js';` (brak zależności od Node/DOM i brak cyklu runtime). **Powiązanie:** `REQ-WATCHERS-01`, `ADR-1`.
- [x] **SH-02** Zaktualizować `packages/shared/src/index.ts`, dodając `export * from './watchers.js';` (z rozszerzeniem `.js` wymaganym przez dualny build CJS+ESM, analogicznie do `./auth.js` i `./api-error.js`). **Wynik:** wszystkie nowe typy, stałe i helpery są eksportowane z `@alert-cenowy/shared`. **Powiązanie:** `REQ-WATCHERS-01`.
- [x] **SH-03** Utworzyć testy jednostkowe Jest w `packages/shared/src/watchers.spec.ts` pokrywające: wartości wszystkich stałych i domyślnych, `getWatcherSearchMode`, oraz `isValidWatcherSearchUrl` (poprawne `olx.pl`/`www.olx.pl` dla `OLX` i `vinted.pl`/`www.vinted.pl` dla `VINTED`, wielkie litery hosta, niezgodność krzyżową platformy, `http://`, `javascript:`, `file://`, `user:pass@`, niestandardowy port `:8443`, podszywania `olx.pl.evil.com`/`notolx.pl`/`www.vinted.pl.example.org`, przekroczenie `2048` znaków, puste/białe znaki i znaki kontrolne). **Powiązanie:** `REQ-WATCHERS-01`.
- [x] **SH-04** Zweryfikować dualny build CJS+ESM i testy pakietu: uruchomić `npm run build:shared && npm run test:shared`. **Wynik:** `packages/shared/dist/cjs/` i `packages/shared/dist/esm/` budują się bez błędów i wszystkie testy Jest przechodzą na zielono. **Powiązanie:** `REQ-WATCHERS-01`.

---

## 2. Database & Prisma Migration (`apps/api/prisma`)

- [x] **DB-01** Rozszerzyć model `Watcher` w `apps/api/prisma/schema.prisma` o 4 pola konfiguracji AI: `aiRequirements String? @map("ai_requirements")`, `aiMatchThreshold Int @default(75) @map("ai_match_threshold")`, `aiReviewThreshold Int @default(45) @map("ai_review_threshold")`, `aiAnalyzeImages Boolean @default(false) @map("ai_analyze_images")`. Zachować istniejące indeksy `@@index([userId, isActive])` i `@@index([userId, platform])` oraz relację `onDelete: Cascade` do `User`. **Nie** dodawać modeli `Listing` ani `PriceHistory`. **Powiązanie:** `REQ-DB-03`, `REQ-DB-08`, `ADR-4`.
- [x] **DB-02** Wygenerować migrację Prisma 7.10.1 (`prisma migrate dev --create-only --name add_watcher_ai_config`) do `apps/api/prisma/migrations/<timestamp>_add_watcher_ai_config/migration.sql` i dopisać ograniczenia `CHECK` z `design.md` sekcji 2.2: `watchers_min_price_non_negative_check`, `watchers_max_price_non_negative_check`, `watchers_price_range_check`, `watchers_ai_match_threshold_range_check`, `watchers_ai_review_threshold_range_check`, `watchers_ai_thresholds_order_check`. Celowo **nie** dodawać `CHECK` XOR dla `query`/`search_url` (kompatybilność wsteczna z istniejącymi rekordami). **Powiązanie:** `REQ-DB-08`.
- [x] **DB-03** Zastosować migrację i wygenerować klienta Prisma: uruchomić `npm run prisma:migrate:deploy && npm run prisma:generate` (przy uruchomionym PostgreSQL przez `npm run db:up`). **Wynik:** klient Prisma w `apps/api/src/generated/prisma/` zawiera nowe pola AI modelu `Watcher`, a migracja jest zapisana w tabeli `_prisma_migrations`. **Powiązanie:** `REQ-DB-03`, `REQ-DB-08`.
- [x] **DB-04** Zweryfikować migrację bazodanową: (a) addytywność dla istniejącego rekordu `Watcher` (otrzymuje `ai_requirements = NULL`, `ai_match_threshold = 75`, `ai_review_threshold = 45`, `ai_analyze_images = false` bez utraty danych), (b) idempotentne odtworzenie schematu (`prisma migrate deploy`) na czystej bazie PostgreSQL, (c) zachowanie indeksów `(user_id, is_active)` i `(user_id, platform)` oraz brak tabel `Listing`, `PriceHistory` i powiadomień. **Powiązanie:** `REQ-DB-03`, `REQ-DB-08`.

---

## 3. Backend (`apps/api/src/modules/watchers` + Swagger + UT)

- [x] **BE-01** Utworzyć walidator stanu wynikowego `apps/api/src/modules/watchers/validators/watcher-state.validator.ts` (`WatcherCandidateState`, czysta funkcja `assertValidWatcherState(state)` wykorzystująca `isValidWatcherSearchUrl` z `@alert-cenowy/shared`, zbierająca wszystkie naruszenia do tablicy i rzucająca `BadRequestException` z angielskimi komunikatami: dokładnie jeden tryb `query`/`searchUrl`, brak `minPrice`/`maxPrice` w trybie `searchUrl`, `minPrice <= maxPrice` w trybie `query`, zgodność `searchUrl` z `platform`, `aiReviewThreshold <= aiMatchThreshold`) oraz towarzyszące testy jednostkowe `apps/api/src/modules/watchers/watcher-state.validator.spec.ts`. **Powiązanie:** `REQ-WATCHERS-03`, `REQ-WATCHERS-06`, `ADR-2`.
- [x] **BE-02** Utworzyć mapper `apps/api/src/modules/watchers/mappers/watcher.mapper.ts` jawnie mapujący encję Prisma `Watcher` na kontrakt `Watcher` z `@alert-cenowy/shared` (`createdAt.toISOString()`, `updatedAt.toISOString()`, **bez** ujawniania pola `userId`). **Powiązanie:** `REQ-WATCHERS-02`, `REQ-WATCHERS-03`.
- [x] **BE-03** Utworzyć DTO odpowiedzi i filtrów:
  - `apps/api/src/modules/watchers/dto/watcher-response.dto.ts` (implementuje `Watcher`, angielskie `@ApiProperty`, realistyczne niesekretne przykłady, `nullable: true` dla pól opcjonalnych),
  - `apps/api/src/modules/watchers/dto/watchers-query.dto.ts` (`platform?` walidowane `@IsIn(PLATFORMS)`, `isActive?` z **jawnym** `@Transform` zamieniającym wyłącznie `'true' -> true` i `'false' -> false` — **zakaz** `@Type(() => Boolean)`! — oraz `@IsBoolean()`, angielskie `@ApiPropertyOptional`).
  **Powiązanie:** `REQ-WATCHERS-04`, `REQ-WATCHERS-08`.
- [x] **BE-04** Utworzyć DTO zapisu:
  - `apps/api/src/modules/watchers/dto/create-watcher.dto.ts` (`name`, `platform`, opcjonalne/nullable `query`, `searchUrl`, `minPrice`, `maxPrice`, `aiRequirements`, opcjonalne non-nullable `aiMatchThreshold`, `aiReviewThreshold`, `aiAnalyzeImages`, `isActive`; stałe z `@alert-cenowy/shared`; `@Transform` przycinający teksty i normalizujący pusty `aiRequirements` do `null`; liczby całkowite `@IsInt()` bez niejawnej konwersji; **brak** pola `userId`),
  - `apps/api/src/modules/watchers/dto/update-watcher.dto.ts` (wszystkie pola opcjonalne z `@IsOptional()` dla pól nullable `query`, `searchUrl`, `minPrice`, `maxPrice`, `aiRequirements` oraz `@ValidateIf((_obj, value) => value !== undefined)` dla pól non-nullable `name`, `platform`, `aiMatchThreshold`, `aiReviewThreshold`, `aiAnalyzeImages`, `isActive`; angielskie `@ApiPropertyOptional` z `nullable: true` dla pól dopuszczających `null`; **brak** pola `userId`).
  **Powiązanie:** `REQ-WATCHERS-02`, `REQ-WATCHERS-03`, `REQ-WATCHERS-06`, `REQ-WATCHERS-08`.
- [x] **BE-05** Utworzyć testy jednostkowe walidacji DTO `apps/api/src/modules/watchers/watchers-dto.spec.ts` (uruchamiające realny `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })`): query `isActive` (`'true'`, `'false'`, `'maybe'`, `'1'`, `'0'`, `''`), `platform` (`'OLX'`, `'VINTED'`, `'ALLEGRO'`), odrzucenie nieznanego pola i `userId`, odrzucenie `name: null` i `isActive: null` w `PATCH`, akceptacja jawnego `null` dla `query`/`searchUrl`/`minPrice`/`maxPrice`/`aiRequirements` w `PATCH`, przycinanie `name`/`query`/`searchUrl`, normalizacja `"   "` w `aiRequirements` do `null`, odrzucenie cen ujemnych/niecałkowitych (`120.5`), akceptacja pustego `{}` w `PATCH`. **Powiązanie:** `REQ-WATCHERS-02`, `REQ-WATCHERS-03`, `REQ-WATCHERS-04`, `REQ-WATCHERS-06`.
- [x] **BE-06** Utworzyć `apps/api/src/modules/watchers/watchers.service.ts` z metodami `create`, `findAll`, `findOne`, `update`, `remove`:
  - wstrzykuje `PrismaService`, zawsze filtruje po `userId`,
  - `create`: łączy DTO z domyślnymi wartościami ze `@alert-cenowy/shared`, wywołuje `assertValidWatcherState`, zapisuje w bazie i zwraca wynik z mappera,
  - `findAll`: filtruje opcjonalnie po `platform` i `isActive`, sortuje `[{ createdAt: 'desc' }, { id: 'desc' }]`,
  - `findOne`: `findFirst({ where: { id, userId } })` -> brak rzuca `NotFoundException('Watcher not found')`,
  - `update`: `findFirst({ where: { id, userId } })` -> merge pól `!== undefined` -> `assertValidWatcherState` -> `prisma.watcher.update({ where: { id, userId }, data })` z przechwyceniem kodu błędu Prisma `P2025` i mapowaniem na `NotFoundException('Watcher not found')`,
  - `remove`: atomowe `prisma.watcher.deleteMany({ where: { id, userId } })`; jeśli `count === 0`, rzuca `NotFoundException('Watcher not found')`.
  **Powiązanie:** `REQ-WATCHERS-02`, `REQ-WATCHERS-03`, `REQ-WATCHERS-04`, `REQ-WATCHERS-05`, `REQ-WATCHERS-06`, `REQ-WATCHERS-07`, `ADR-2`, `ADR-3`.
- [x] **BE-07** Utworzyć `apps/api/src/modules/watchers/watchers.controller.ts` pod ścieżką `watchers` (z globalnym prefiksem `/api`): `@UseGuards(JwtAuthGuard)`, `@ApiTags('watchers')`, `@ApiBearerAuth(SWAGGER_BEARER_SECURITY_NAME)`, 5 endpointów (`POST`, `GET`, `GET :id`, `PATCH :id`, `DELETE :id` z `@HttpCode(HttpStatus.NO_CONTENT)`), tożsamość pobierana wyłącznie przez `@CurrentUser() user: AuthUser`, parametr `:id` walidowany przez `new ParseUUIDPipe()` (bez zawężania wyłącznie do v4). Wszystkie opisy `@ApiOperation`, `@ApiParam`, `@ApiQuery` i odpowiedzi (`200`, `201`, `204`, `400`, `401`, `404` z `ApiErrorResponseDto`) napisać wyłącznie **po angielsku**. **Powiązanie:** `REQ-WATCHERS-02`–`REQ-WATCHERS-08`.
- [x] **BE-08** Utworzyć `apps/api/src/modules/watchers/watchers.module.ts` (importuje wyłącznie `AuthModule`, bez cykli), zarejestrować `WatchersModule` w `apps/api/src/app.module.ts` oraz dodać tag `.addTag('watchers', 'Price alert (watcher) configuration CRUD for authenticated users')` w `apps/api/src/swagger.ts`. **Powiązanie:** `REQ-WATCHERS-08`, architektura modularnego monolitu.
- [x] **BE-09** Utworzyć testy jednostkowe Jest:
  - `apps/api/src/modules/watchers/watchers.service.spec.ts` (`create` z domyślnymi wartościami AI i trybem `searchUrl`, odrzucenie niespójnych progów z domyślnym `45`, `findAll` z/bez filtrów i sortowaniem, `findOne` sukces/`404`, `update` merge, przełączenie trybu, puste `{}`, wyścig `P2025 -> 404`, `remove` sukces i `count === 0 -> 404`),
  - `apps/api/src/modules/watchers/watchers.controller.spec.ts` (weryfikacja delegacji `user.id` z `@CurrentUser()` do każdej metody `WatchersService` i metadanych guardów/Swagger).
  **Powiązanie:** `REQ-WATCHERS-02`–`REQ-WATCHERS-07`.
- [x] **BE-10** Zweryfikować kompilację i testy jednostkowe backendu: uruchomić `npm run build:api && npm run test:api`. **Wynik:** brak błędów TypeScript i 100% przechodzących testów jednostkowych API. **Powiązanie:** `REQ-WATCHERS-02`–`REQ-WATCHERS-08`.

---

## 4. Frontend (`apps/web/` + UT)

- [x] **FE-01** Rozszerzyć `apps/web/src/lib/api/apiClient.ts` o metody skrótowe `patch<T>(path, body?, options?)` oraz `delete<T>(path, options?)` w interfejsie `ApiClient` i `createApiClient`, delegujące do istniejącego `executeRequest` (pełne wsparcie *single-flight refresh* oraz `sessionEpoch`). **Powiązanie:** `REQ-WEB-13`, `REQ-WEB-14`, `REQ-WEB-15`, `ADR-5`.
- [x] **FE-02** Rozszerzyć `apps/web/src/lib/api/apiError.ts`: dodać `'watchers'` do `ApiErrorContext`, obsłużyć `statusCode === 404` dla kontekstu `'watchers'` (`errors.watcherNotFound`), oraz rozszerzyć `mapValidationMessageToPolish` o czytelne polskie komunikaty dla błędów walidacji pól Watchers (`name`, `platform`, `query`, `searchUrl`, `minPrice`, `maxPrice`, `aiRequirements`, `aiMatchThreshold`, `aiReviewThreshold`, `isActive`) z fallbackiem `errors.badRequest`. **Powiązanie:** `REQ-WEB-14`, `REQ-WEB-15`, `ADR-5`.
- [x] **FE-03** Rozszerzyć `apps/web/src/app/queryClient.ts` o `queryKeys.watchers`: `all(userId)`, `list(userId, filters)` (normalizacja `undefined -> null` dla `platform` i `isActive`) oraz `detail(userId, id)`. Zapewnić, że klucze zawsze zawierają `userId`. **Powiązanie:** `REQ-WEB-13`, `ADR-6`.
- [x] **FE-04** Zaktualizować `apps/web/src/i18n/locales/pl.json` (i zweryfikować automatyczną aktualizację typów przez `apps/web/src/i18n/i18next.d.ts`): zastąpić tymczasową gałąź `watchers` pełnym słownikiem (`title`, `subtitle`, `addButton`, `addFirstButton`, `filters.*`, `empty.*`, `status.*`, `card.*`, `form.*`, `deleteDialog.*`, `feedback.*`), dodać `errors.watcherNotFound` oraz klucze `errors.validation.*` dla Watchers. Usunąć stare teksty zawierające „Etap 5 — wkrótce”. **Powiązanie:** `REQ-WEB-10`, `REQ-WEB-16`.
- [x] **FE-05** Utworzyć `apps/web/src/features/watchers/watchersApi.ts` z funkcjami `listWatchers(filters?)`, `getWatcher(id)`, `createWatcher(payload)`, `updateWatcher(id, payload)`, `deleteWatcher(id)` korzystającymi z `apiClient` i budującymi query string przez `URLSearchParams` (wysyła `platform` tylko gdy zdefiniowane, `isActive` jako `'true'`/`'false'` tylko gdy `boolean`). **Powiązanie:** `REQ-WEB-13`, `REQ-WEB-14`, `REQ-WEB-15`.
- [x] **FE-06** Utworzyć `apps/web/src/features/watchers/useWatchers.ts` z hookami TanStack Query: `useWatchersQuery(filters)` (odczytuje `user` z `useAuth()`, `queryKey: queryKeys.watchers.list(user.id, filters)`, `enabled: Boolean(user?.id)`), oraz mutacjami `useCreateWatcherMutation`, `useUpdateWatcherMutation`, `useToggleWatcherMutation`, `useDeleteWatcherMutation` (w `onSuccess` wywołują `invalidateQueries({ queryKey: queryKeys.watchers.all(userId) })`; bez optymistycznej zmiany stanu dla `isActive`, aby przy błędzie API stan zawsze odpowiadał serwerowi). **Powiązanie:** `REQ-WEB-13`, `REQ-WEB-14`, `REQ-WEB-15`, `ADR-6`.
- [x] **FE-07** Utworzyć `apps/web/src/features/watchers/useWatcherForm.ts` oparty na `@tanstack/react-form`, używający wyłącznie stałych i `isValidWatcherSearchUrl` z `@alert-cenowy/shared`. Zaimplementować: walidację klienta zgodną z `REQ-WATCHERS-03`/`REQ-WATCHERS-06` (długości, `minPrice <= maxPrice`, `aiReviewThreshold <= aiMatchThreshold`, zgodność `searchUrl` z `platform`, liczby całkowite) oraz builder payloadu: dla `POST` tylko pola aktywnego trybu; dla `PATCH` jawne `null` dla pól należących do poprzedniego trybu (`query: null, minPrice: null, maxPrice: null` przy przejściu na `searchUrl` lub `searchUrl: null` przy przejściu na `query`) oraz dla wyczyszczonych pól nullable (`minPrice`, `maxPrice`, `aiRequirements`). **Powiązanie:** `REQ-WEB-14`.
- [x] **FE-08** Utworzyć komponenty prezentacyjne:
  - `apps/web/src/features/watchers/WatcherFilters.tsx` (filtry platformy: Wszystkie/OLX/Vinted oraz statusu: Wszystkie/Aktywne/Wstrzymane, przycisk „Wyczyść filtry”, elastyczny układ `flex-wrap` dla `375px`),
  - `apps/web/src/features/watchers/WatcherCard.tsx` (nazwa, platforma tekstem, status „Aktywny”/„Wstrzymany” tekstem i stylem, tryb `query` + zakres cen lub klikalny `<a target="_blank" rel="noopener noreferrer">` renderowany **wyłącznie**, gdy `isValidWatcherSearchUrl(watcher.searchUrl, watcher.platform)` zwraca `true`, podsumowanie progów AI / wskaźnik analizy zdjęć / skrócone `aiRequirements`, przełącznik `<button role="switch" aria-checked={...}>` z blokadą `disabled` i `aria-busy="true"` w trakcie zapisu, przyciski „Edytuj” i „Usuń”, klasy `min-w-0` i `break-all`/`break-words`).
  **Powiązanie:** `REQ-WEB-10`, `REQ-WEB-15`, `REQ-WEB-16`.
- [x] **FE-09** Utworzyć dostępne modale:
  - `apps/web/src/features/watchers/WatcherFormDialog.tsx` (`role="dialog"`, `aria-modal="true"`, `aria-labelledby`, obsługa `Escape`, zarządzanie i przywracanie fokusu; `radiogroup` wyboru trybu „Fraza i ceny” / „Gotowy link”; dynamiczny placeholder `WATCHER_SEARCH_URL_EXAMPLES[platform]`; sekcja AI z domyślnymi `75`/`45`/`false`; komunikaty błędów powiązane przez `aria-invalid`, `aria-describedby`, `role="alert"`; blokada przycisku zapisu w trakcie `isPending`; zachowanie danych formularza przy błędzie API),
  - `apps/web/src/features/watchers/DeleteWatcherDialog.tsx` (`role="dialog"`, `aria-modal="true"`, `aria-labelledby`, nazwa usuwanego alertu, przyciski „Anuluj” i „Usuń alert”, `Escape` zamyka bez żądania, bez natywnych `window.confirm`/`window.alert`).
  **Powiązanie:** `REQ-WEB-14`, `REQ-WEB-15`, `REQ-WEB-16`.
- [x] **FE-10** Utworzyć `apps/web/src/features/watchers/WatchersSection.tsx` (nagłówek „Twoje alerty” + przycisk „Dodaj alert”, `WatcherFilters`, stany: ładowanie, empty state bez alertów z „Dodaj pierwszy alert”, empty state po filtrach z „Wyczyść filtry”, błąd pobierania w `role="alert"` z „Spróbuj ponownie”, lista `WatcherCard`, komunikat potwierdzenia `role="status"` po mutacji, integracja `WatcherFormDialog` i `DeleteWatcherDialog`). Zastąpić `<WatchersPlaceholder />` w `apps/web/src/features/dashboard/DashboardPage.tsx` komponentem `<WatchersSection />`, usunąć nieużywany `apps/web/src/features/dashboard/WatchersPlaceholder.tsx` oraz wyszukać i zaktualizować ewentualne istniejące testy `apps/web/`, które odwoływały się do placeholdera / tekstu „Etap 5 — wkrótce”. **Powiązanie:** `REQ-WEB-10`, `REQ-WEB-13`, `REQ-WEB-14`, `REQ-WEB-15`.
- [x] **FE-11** Utworzyć testy jednostkowe i komponentowe Vitest + RTL:
  - `apps/web/src/features/watchers/watchersApi.spec.ts` (budowanie query string, metody `GET`/`POST`/`PATCH`/`DELETE`),
  - `apps/web/src/features/watchers/WatchersSection.spec.tsx` (ładowanie, empty state bez alertów, empty state po filtrach + reset, błąd + „Spróbuj ponownie”, brak tekstu „Etap 5 — wkrótce”, komunikaty `role="status"` po akcjach),
  - `apps/web/src/features/watchers/WatcherFormDialog.spec.tsx` (tworzenie w obu trybach, walidacja klienta blokująca HTTP dla `minPrice > maxPrice`, `aiReviewThreshold > aiMatchThreshold`, błędnej domeny i `http://`, przełączenie trybu wysyłające jawne `null` w `PATCH`, zachowanie danych i odblokowanie przycisku przy błędzie API),
  - `apps/web/src/features/watchers/WatcherCard.spec.tsx` (przełącznik `isActive` sukces i błąd, renderowanie bezpiecznego linku `searchUrl` i brak `<a>` dla niebezpiecznego URL),
  - `apps/web/src/features/watchers/DeleteWatcherDialog.spec.tsx` (anulowanie, `Escape`, potwierdzenie usunięcia),
  - testy dla rozszerzeń `apiClient` (`patch`, `delete`) oraz `apiError` (`404` w kontekście `'watchers'`, mapowanie błędów walidacji Watchers).
  **Powiązanie:** `REQ-WEB-17`.
- [x] **FE-12** Zweryfikować build i testy frontendu: uruchomić `npm run build:web && npm run test:web`. **Wynik:** brak błędów TypeScript/Vite i 100% przechodzących testów Vitest. **Powiązanie:** `REQ-WEB-17`.

---

## 5. Testy E2E & QA

- [x] **QA-01** Utworzyć testy API E2E (Jest + Supertest + prawdziwy PostgreSQL po migracji Etapu 5) w `apps/api/test/watchers.e2e-spec.ts` pokrywające: pełny cykl CRUD (`POST`, `GET`, `GET :id`, `PATCH`, `DELETE`), filtrowanie po `platform` i `isActive`, sortowanie `createdAt DESC, id DESC`, błędy `400` (nieznane pola, próba nadpisania `userId`, niepoprawny UUID, błędne query params, brak trybu / oba tryby, `minPrice > maxPrice`, `minPrice`/`maxPrice` w trybie `searchUrl`, niezgodny host / `http://`, niespójne progi AI również z domyślnym `45`, niekompletne przełączenie trybu w `PATCH`), błędy `401` bez/z błędnym tokenem oraz **izolację multi-tenant między 2 użytkownikami (A i B)**: lista A nie zawiera alertów B, a `GET`/`PATCH`/`DELETE` na cudzym ID zwracają `404 Not Found` w tym samym formacie co nieistniejący UUID i nie modyfikują rekordu w bazie. **Powiązanie:** `REQ-WATCHERS-02`–`REQ-WATCHERS-07`.
- [x] **QA-02** Dodać w `apps/api/test/watchers.e2e-spec.ts` (lub wydzielonym pliku Swagger E2E) asercje dla `GET /api/docs-json`: obecność tagu `watchers` z angielskim opisem, ścieżki `/api/watchers` (`get`, `post`) oraz `/api/watchers/{id}` (`get`, `patch`, `delete`), deklaracja zabezpieczenia `bearer`, kody odpowiedzi (`200`, `201`, `204`, `400`, `401`, `404`) oraz brak polskich napisów w opisach operacji i schematów `watchers`. **Powiązanie:** `REQ-WATCHERS-08`.
- [x] **QA-03** Utworzyć testy Playwright E2E w `e2e/watchers.spec.ts` (Chromium, uruchamiane na realnym API + PostgreSQL + SPA): rejestracja Użytkownika A -> weryfikacja empty state i braku „Etap 5 — wkrótce” -> utworzenie alertu `OLX` (tryb frazy z cenami) i `VINTED` (tryb `searchUrl` z konfiguracją AI) -> filtrowanie po platformie i statusie -> przełączenie `isActive` -> edycja alertu i przełączenie trybu wyszukiwania -> odświeżenie strony (trwałość danych z PostgreSQL) -> anulowanie i potwierdzenie usunięcia alertu -> wylogowanie -> logowanie jako Użytkownik B (potwierdzenie braku wycieku alertów A) -> sprawdzenie braku poziomego scrolla (`overflow-x`) na viewportach `375x812` i `1280x720`. W razie potrzeby zaktualizować istniejące testy `e2e/`, jeśli sprawdzały stary placeholder. **Powiązanie:** `REQ-WEB-13`, `REQ-WEB-14`, `REQ-WEB-15`, `REQ-WEB-16`, `REQ-WEB-17`.
- [x] **QA-04** Przeprowadzić manualno-eksploracyjne testy QA w przeglądarce na `localhost` (lista, empty state, filtry, tworzenie w obu trybach, walidacja klienta, edycja + zmiana trybu, przełącznik `isActive`, dialog usuwania, obsługa klawiaturą `Tab`/`Enter`/`Escape`, brak regresji profilu i karty statusu API/DB, izolacja kont A/B, RWD `375px` i `1280px+`) i zapisać dowody (screenshoty) w `openspec/changes/add-watchers-crud/test-evidence/`. **Powiązanie:** `REQ-WEB-10`, `REQ-WEB-13`–`REQ-WEB-16`.
- [x] **QA-05** Sporządzić raport `openspec/changes/add-watchers-crud/qa-report.md` zawierający status każdego przetestowanego scenariusza, odnośniki do zrzutów ekranu w `test-evidence/`, listę wykrytych błędów (jeśli wystąpią) oraz rekomendację gotowości do code review. **Powiązanie:** proces SDLC OpenSpec.

---

## 6. Code Review & Końcowe Guardrails

- [x] **GR-01** Przeprowadzić niezależne `code-reviewer` (read-only, maks. 3 cykle): pytania kierować jako `[QUESTION -> business-analyst]` / `[QUESTION -> architect]`, uwagi przypisywać w `openspec/changes/add-watchers-crud/review.md`, dopisywać sekcje `## Poprawki — cykl review N/3` w `tasks.md` i powtarzać testy po poprawkach, aż do uzyskania statusu `APPROVED` (lub eskalacji do użytkownika po 3 cyklach). **Powiązanie:** workflow SDLC (`AGENTS.md`).
- [x] **GR-02** Uruchomić pełną bramkę jakości `npm run guardrails` (`lint` + `format:check` + `audit` + `build` + `test:unit` + `test:e2e`). **Wynik:** wszystkie kroki kończą się kodem wyjścia `0` bez pominiętych testów. **Powiązanie:** `AGENTS.md`, `REQ-WATCHERS-*`, `REQ-DB-*`, `REQ-WEB-*`.
- [x] **GR-03** Przedstawić użytkownikowi zwięzłe podsumowanie wykonanych zmian, wyników `npm run guardrails`, raportu `qa-report.md` i review oraz zapytać o decyzję ws. archiwizacji zmiany w `openspec/changes/archive/` i wykonania `git commit` (**nie** wykonywać `git commit` ani `git push` automatycznie). **Powiązanie:** `AGENTS.md`.

---

## Poprawki — cykl review 1/3

Źródło: [review.md](./review.md) — werdykt `CHANGES_REQUESTED` (`1 MAJOR`, `6 MINOR`, `3 SUGGESTION`, brak pytań do BA/Architekta). W cyklu 1/3 realizujemy wszystkie `MAJOR`, wszystkie `MINOR` oraz szybkie poprawki `SUGGESTION` #8, #9 i #10.

### Backend (`backend-implementer`)

- [x] **RV1-BE-01** (`MAJOR` #1) Naprawić spójność przykładów Swagger/OpenAPI (wyłącznie po angielsku, bez mieszania trybu frazy z `searchUrl`):
  - w `apps/api/src/modules/watchers/watchers.controller.ts` dodać na `POST /api/watchers` dekorator `@ApiBody({ type: CreateWatcherDto, examples: { keywordMode: ..., searchUrlMode: ... } })` z dwoma kompletnymi, poprawnymi przykładami przechodzącymi walidację (tryb frazy z `query` + opcjonalnymi `minPrice`/`maxPrice` bez `searchUrl`; tryb linku z `searchUrl` bez `query`/`minPrice`/`maxPrice`),
  - w `apps/api/src/modules/watchers/dto/create-watcher.dto.ts` ustawić spójny domyślny przykład trybu frazy (`searchUrl` z `example: null`),
  - w `apps/api/src/modules/watchers/dto/watcher-response.dto.ts` ustawić spójny domyślny przykład trybu frazy (`searchUrl` z `example: null`),
  - zweryfikować `apps/api/src/modules/watchers/dto/update-watcher.dto.ts` (obecnie spójny tryb `searchUrl` z `query: null`, `minPrice: null`, `maxPrice: null` — pozostawić spójny lub doprecyzować opis bez mieszania trybów) oraz zaktualizować/rozszerzyć `apps/api/src/modules/watchers/watchers.controller.spec.ts`, jeśli weryfikuje metadane Swagger.
  **Powiązanie:** `REQ-WATCHERS-08`, `REQ-WATCHERS-03`.
- [x] **RV1-BE-02** (`MINOR` #7) Wydzielić zduplikowane helpery `isDefined`, `trimString` oraz `normalizeOptionalText` z `apps/api/src/modules/watchers/dto/create-watcher.dto.ts` i `apps/api/src/modules/watchers/dto/update-watcher.dto.ts` do wspólnego pliku `apps/api/src/modules/watchers/dto/watcher-dto.helpers.ts` i zaimportować je w obu DTO. Zachować pełne przejście testów w `apps/api/src/modules/watchers/watchers-dto.spec.ts` (ew. dodać krótkie UT dla helperów, jeśli nie są w pełni pokryte). **Powiązanie:** jakość kodu / DRY.

### Frontend (`frontend-implementer`)

- [x] **RV1-FE-01** (`MINOR` #2) Uzupełnić `mapValidationMessageToPolish` w `apps/web/src/lib/api/apiError.ts` o warunek dla `normalized.includes('searchurl must be longer than or equal to')` mapowany na `i18n.t('errors.validation.searchUrlInvalid')`. **Powiązanie:** `REQ-WEB-14`.
- [x] **RV1-FE-02** (`MINOR` #3) Poprawić stylowanie przycisku „Wyczyść filtry” w `apps/web/src/features/watchers/WatcherFilters.tsx` — usunąć kolidujące nadpisanie `text-blue-700 hover:bg-blue-50` na `<Button variant="ghost">`, zastępując je spójnym wariantem/klasami bez konfliktu z bazowym `variantClasses.ghost` (np. czysty `variant="ghost"` lub dedykowane spójne stylowanie). **Powiązanie:** `REQ-WEB-16`.
- [x] **RV1-FE-03** (`MINOR` #4) W `apps/web/src/features/watchers/WatchersSection.tsx` usunąć `disabled={watchersQuery.isPending}` z `<WatcherFilters ... />`, aby zmiana filtra nie blokowała `<select>` i nie zrywała fokusu klawiatury w trakcie pobierania listy. **Powiązanie:** `REQ-WEB-13`, `REQ-WEB-16`.
- [x] **RV1-FE-04** (`MINOR` #5 + `SUGGESTION` #8) Poprawić dostępność i reużywalność komponentów modali:
  - dodać prosty wspólny hook/helper *focus trap* (np. `apps/web/src/features/watchers/useFocusTrap.ts` lub wspólny helper dla dialogów) cyklicznie utrzymujący fokus (`Tab` / `Shift+Tab`) wewnątrz aktywnego kontenera dialogu (z pominięciem elementów `disabled`/niewidocznych),
  - podpiąć *focus trap* w `apps/web/src/features/watchers/WatcherFormDialog.tsx` oraz `apps/web/src/features/watchers/DeleteWatcherDialog.tsx`,
  - w `apps/web/src/components/ui/Button.tsx` dodać opcjonalny props `ref?: Ref<HTMLButtonElement>` (React 19) i przekazać go do `<button>`,
  - w `apps/web/src/features/watchers/DeleteWatcherDialog.tsx` zastąpić ręcznie skopiowane klasy przycisku „Anuluj” przez `<Button ref={cancelButtonRef} variant="secondary" disabled={isDeleting} onClick={onCancel}>`.
  **Powiązanie:** `REQ-WEB-14`, `REQ-WEB-15`, `REQ-WEB-16`.
- [x] **RV1-FE-05** (`MINOR` #6) Dodać guard `if (deleteMutation.isPending) { return; }` na początku `handleConfirmDelete` w `apps/web/src/features/watchers/WatchersSection.tsx`, aby zapobiec równoległemu wywołaniu mutacji `DELETE`. **Powiązanie:** `REQ-WEB-15`.
- [x] **RV1-FE-06** (`SUGGESTION` #9) Wygładzić copy i formatowanie cen:
  - w `apps/web/src/i18n/locales/pl.json` usunąć powtórzone słowo „domyślnie” w `watchers.form.aiSectionDescription` i `watchers.form.aiAnalyzeImagesHint`,
  - sprawdzić istniejące testy (`apps/web/` oraz `e2e/`) i — **tylko bez psucia istniejących asercji** — zaktualizować przestarzałe sformułowania „nadchodzących” / „przyszłe” w `dashboard.subtitle` i `auth.register.subtitle`,
  - w `apps/web/src/features/watchers/WatcherCard.tsx` sformatować ceny przez `Intl.NumberFormat('pl-PL')` (np. helper modułowy `priceFormatter`), a następnie zweryfikować i w razie zmiany separatora zaktualizować asercję `1000–2500 zł` w `apps/web/src/features/watchers/WatcherCard.spec.tsx` (oraz sprawdzić `e2e/watchers.spec.ts` pod kątem formatu cen).
  **Powiązanie:** `REQ-WEB-10`, `REQ-WEB-16`.
- [x] **RV1-FE-07** (`SUGGESTION` #10) Uzupełnić testy jednostkowe i komponentowe Vitest + RTL:
  - w `apps/web/src/features/watchers/WatchersSection.spec.tsx`: test błędu `DELETE` (dialog pozostaje otwarty, wyświetla `role="alert"`, karta alertu pozostaje na liście) oraz weryfikacja, że filtry pozostają aktywne (nie-`disabled`) podczas `isPending` i guard nie duplikuje żądania `DELETE`,
  - w `apps/web/src/lib/api/apiError.test.ts`: test mapowania `'searchUrl must be longer than or equal to 1 characters'` na polski komunikat,
  - testy *focus trap* (`Tab` na ostatnim elemencie wraca na pierwszy, `Shift+Tab` na pierwszym przechodzi na ostatni) w `DeleteWatcherDialog.spec.tsx` i/lub `WatcherFormDialog.spec.tsx` (oraz/lub dedykowanym teście hooka `useFocusTrap.spec.ts`).
  **Powiązanie:** `REQ-WEB-17`.

### Testy E2E (`automation-tester`)

- [x] **RV1-QA-01** (`MAJOR` #1) Rozszerzyć sekcję Swagger/OpenAPI w `apps/api/test/watchers.e2e-spec.ts` o asercje sprawdzające, że:
  - każdy przykład z `paths['/api/watchers'].post.requestBody.content['application/json'].examples` (`keywordMode`, `searchUrlMode`) nie miesza `query`/`minPrice`/`maxPrice` z `searchUrl`,
  - domyślne `example` pól schematów `CreateWatcherDto` oraz `WatcherResponseDto` nie mieszają `query`/`minPrice`/`maxPrice` z `searchUrl`,
  - wysłanie **każdego** przykładu z `examples` dla `POST /api/watchers` przez HTTP (z poprawnym tokenem Bearer) zwraca `201 Created` (i opcjonalnie sprząta utworzone rekordy w `afterEach`/cleanup).
  **Powiązanie:** `REQ-WATCHERS-08`, `REQ-WATCHERS-03`.

### Weryfikacja i kolejny cykl

- [x] **RV1-VER-01** Po wykonaniu wszystkich zadań `RV1-*` uruchomić testy i build dla zmienionych obszarów (`npm run build:api && npm run test:api`, `npm run build:web && npm run test:web`, API E2E `watchers.e2e-spec.ts`, ewentualnie Playwright `e2e/watchers.spec.ts` jeśli zmieniły się teksty/format cen) oraz zaktualizować `review.md` w **cyklu review 2/3** (`code-reviewer`). **Powiązanie:** workflow SDLC (`AGENTS.md`).

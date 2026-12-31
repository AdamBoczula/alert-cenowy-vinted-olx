# Design: Etap 5 — Kontekst użytkownika i konfiguracja alertów (Watchers)

- **Nazwa zmiany:** `add-watchers-crud`
- **Etap roadmapy:** Etap 5 — Kontekst użytkownika i konfiguracja alertów (Watchers)
- **Status:** Archived (2026-12-30)
- **Autor:** `architect`
- **Powiązane dokumenty:** [proposal.md](./proposal.md), [specs/watchers/spec.md](./specs/watchers/spec.md), [specs/database/spec.md](./specs/database/spec.md), [specs/web/spec.md](./specs/web/spec.md)

> **Konwencja nazewnictwa:** Dokumentacja architektoniczna jest po polsku; identyfikatory, nazwy plików, kontrakty TypeScript oraz wszystkie opisy Swagger / OpenAPI pozostają po angielsku (zgodnie z `AGENTS.md`).

---

## 1. Architektura ogólna i granice modułów

Rozwiązanie wpisuje się w istniejącą architekturę **modularnego monolitu** w NestJS (`apps/api`), oddzielnego SPA w React/Vite (`apps/web`) oraz pakietu współdzielonych kontraktów (`@alert-cenowy/shared`).

```mermaid
flowchart LR
  subgraph Web["apps/web (React + Vite SPA)"]
    Dashboard["DashboardPage.tsx"]
    WatchersUI["features/watchers/\n(WatchersSection, Form, Dialog)"]
    RQ["TanStack Query\n(cache scoped by user.id)"]
    ApiClient["lib/api/apiClient.ts\n(single-flight refresh)"]
  end

  subgraph Shared["packages/shared (@alert-cenowy/shared)"]
    SharedWatchers["src/watchers.ts\n(types, constants, URL validator)"]
  end

  subgraph Api["apps/api (NestJS modular monolith)"]
    AppMod["AppModule"]
    AuthMod["AuthModule\n(exports JwtAuthGuard)"]
    PrismaMod["PrismaModule (@Global)\n(exports PrismaService)"]
    WatchersMod["WatchersModule\n(Controller, Service, DTOs, Mapper)"]
  end

  DB[("PostgreSQL\n(users, refresh_tokens, watchers)")]

  Dashboard --> WatchersUI
  WatchersUI --> RQ --> ApiClient
  ApiClient -- "REST /api/watchers\nAuthorization: Bearer JWT" --> WatchersMod
  AppMod --> AuthMod
  AppMod --> PrismaMod
  AppMod --> WatchersMod
  WatchersMod -- "imports" --> AuthMod
  WatchersMod -- "uses @Global" --> PrismaMod
  PrismaMod --> DB

  WatchersUI -. "imports" .-> SharedWatchers
  WatchersMod -. "imports" .-> SharedWatchers
```

### Zasady granic modułów (brak cykli)
- `WatchersModule` importuje wyłącznie `AuthModule` (aby uzyskać `JwtAuthGuard` wraz z jego zależnościami `TokenService` i `PrismaService`). `PrismaModule` jest oznaczony `@Global()`, więc `PrismaService` jest dostępny bez dodatkowych importów.
- `AuthModule` **nie** importuje `WatchersModule` — graf zależności jest ściśle acykliczny: `AppModule -> WatchersModule -> AuthModule -> PrismaModule`.
- `apps/web/src/features/watchers/` komunikuje się z backendem wyłącznie przez REST API (`/api/watchers`) z użyciem istniejącego `apiClient` (automatyczny `Authorization: Bearer <token>` i *single-flight refresh* przy `401`).
- `@alert-cenowy/shared` pozostaje czystym pakietem TypeScript bez zależności od Node.js, DOM, NestJS ani Reacta.

### Kluczowe decyzje architektoniczne (ADR)

| ID | Decyzja | Rozważane alternatywy | Uzasadnienie |
| --- | --- | --- | --- |
| **ADR-1** | Jedno źródło prawdy w `packages/shared/src/watchers.ts` (typy, stałe, helper `isValidWatcherSearchUrl`). | Duplikacja stałych i regexów osobno w `apps/api` i `apps/web`. | Gwarantuje identyczne limity i reguły hostów po stronie klienta i serwera; prosty kod bez zewnętrznych zależności. |
| **ADR-2** | Dwuetapowa walidacja: DTO (`class-validator`) + walidator stanu wynikowego w `WatchersService` (`validateWatcherState`). | Tylko dekoratory `class-validator` na poziomie pól DTO. | W operacji `PATCH` reguły między-polowe (`query` vs `searchUrl`, `minPrice <= maxPrice`, `searchUrl` vs `platform`, `aiReviewThreshold <= aiMatchThreshold`) zależą od połączenia istniejącego rekordu w DB z polami patcha — nie da się ich bezpiecznie ocenić z samego DTO. |
| **ADR-3** | Ścisła izolacja multi-tenant przez `{ id, userId }` oraz odpowiedź `404 Not Found` dla cudzych rekordów. | Zwracanie `403 Forbidden` dla cudzego ID. | `404` uniemożliwia wykrywanie istnienia cudzych identyfikatorów (*IDOR / resource enumeration*) i spełnia `REQ-WATCHERS-02`. |
| **ADR-4** | Progi AI jako liczby całkowite `0–100` (`aiMatchThreshold = 75`, `aiReviewThreshold = 45`), `aiAnalyzeImages = false`. | Liczby zmiennoprzecinkowe `0.0–1.0` lub etykiety enum. | Prostsze w formularzach UI, brak błędów zaokrągleń, naturalne ograniczenie `CHECK` w PostgreSQL i domyślna oszczędność kosztów API Gemini w Etapie 8. |
| **ADR-5** | Rozszerzenie `apiClient` o metody `patch` i `delete` oraz `apiError` o kontekst `'watchers'` (z obsługą `404`). | Bezpośrednie wywoływanie `apiClient.request(..., { method: 'PATCH' })` w każdym miejscu. | Minimalna, spójna zmiana w `apps/web/src/lib/api/` (obok istniejących `get` i `post`); czytelniejszy `watchersApi.ts` i poprawne polskie komunikaty dla `404`. |
| **ADR-6** | Klucze cache TanStack Query zawierają `user.id` (np. `['watchers', userId, 'list', normalizedFilters]`) **oraz** czyszczenie cache w `AuthProvider`. | Sam `queryClient.clear()` bez `user.id` w kluczu. | Podwójna ochrona (*defense-in-depth*): nawet w scenariuszach wyścigu lub odświeżenia sesji dane użytkownika A nie mogą pojawić się pod kluczem użytkownika B. |

---

## 2. Schemat bazy danych i strategia migracji (Prisma 7.10.1)

### 2.1 Rozszerzenie modelu `Watcher` w `apps/api/prisma/schema.prisma`

Dodajemy wyłącznie cztery kolumny konfiguracji AI przygotowane pod Etap 8. **Nie tworzymy** modeli `Listing` ani `PriceHistory`.

```prisma
model Watcher {
  id                String              @id @default(uuid()) @db.Uuid
  userId            String              @map("user_id") @db.Uuid
  name              String
  platform          MarketplacePlatform
  query             String?
  searchUrl         String?             @map("search_url")
  minPrice          Int?                @map("min_price")
  maxPrice          Int?                @map("max_price")
  aiRequirements    String?             @map("ai_requirements")
  aiMatchThreshold  Int                 @default(75) @map("ai_match_threshold")
  aiReviewThreshold Int                 @default(45) @map("ai_review_threshold")
  aiAnalyzeImages   Boolean             @default(false) @map("ai_analyze_images")
  isActive          Boolean             @default(true) @map("is_active")
  createdAt         DateTime            @default(now()) @map("created_at")
  updatedAt         DateTime            @updatedAt @map("updated_at")

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId, isActive])
  @@index([userId, platform])
  @@map("watchers")
}
```

| Pole Prisma | Kolumna PostgreSQL | Typ SQL | Null | Domyślna wartość |
| --- | --- | --- | --- | --- |
| `aiRequirements` | `ai_requirements` | `TEXT` | TAK | `NULL` |
| `aiMatchThreshold` | `ai_match_threshold` | `INTEGER` | NIE | `75` |
| `aiReviewThreshold` | `ai_review_threshold` | `INTEGER` | NIE | `45` |
| `aiAnalyzeImages` | `ai_analyze_images` | `BOOLEAN` | NIE | `false` |

### 2.2 Indeksy i integralność (`CHECK` constraints)

- **Indeksy:** zachowujemy istniejące `@@index([userId, isActive])` oraz `@@index([userId, platform])`. W Etapie 5 nie dodajemy nowych indeksów — lista jest zawsze filtrowana po `user_id` i zawiera niewielką liczbę alertów per użytkownik (indeks pod sortowanie `(user_id, created_at DESC, id DESC)` można dodać później, gdy zajdzie potrzeba).
- **Ograniczenia `CHECK` (SQL w pliku migracji):** jako warstwę obrony w głąb (*defense-in-depth*) rekomendujemy dopisanie w wygenerowanym `migration.sql` ograniczeń zakresowych:

```sql
-- Additive columns (generated by Prisma)
ALTER TABLE "watchers"
  ADD COLUMN "ai_requirements" TEXT,
  ADD COLUMN "ai_match_threshold" INTEGER NOT NULL DEFAULT 75,
  ADD COLUMN "ai_review_threshold" INTEGER NOT NULL DEFAULT 45,
  ADD COLUMN "ai_analyze_images" BOOLEAN NOT NULL DEFAULT false;

-- Domain integrity CHECK constraints (defense-in-depth)
ALTER TABLE "watchers"
  ADD CONSTRAINT "watchers_min_price_non_negative_check"
    CHECK ("min_price" IS NULL OR "min_price" >= 0),
  ADD CONSTRAINT "watchers_max_price_non_negative_check"
    CHECK ("max_price" IS NULL OR "max_price" >= 0),
  ADD CONSTRAINT "watchers_price_range_check"
    CHECK ("min_price" IS NULL OR "max_price" IS NULL OR "min_price" <= "max_price"),
  ADD CONSTRAINT "watchers_ai_match_threshold_range_check"
    CHECK ("ai_match_threshold" >= 0 AND "ai_match_threshold" <= 100),
  ADD CONSTRAINT "watchers_ai_review_threshold_range_check"
    CHECK ("ai_review_threshold" >= 0 AND "ai_review_threshold" <= 100),
  ADD CONSTRAINT "watchers_ai_thresholds_order_check"
    CHECK ("ai_review_threshold" <= "ai_match_threshold");
```

> **Uwaga o kompatybilności z istniejącymi rekordami:** celowo **nie** dodajemy w tej migracji ograniczenia `CHECK` wymuszającego XOR `query` vs `search_url`, aby uniknąć błędu `prisma migrate deploy`, gdyby w lokalnej bazie deweloperskiej istniał starszy testowy rekord z Etapu 3 (z pustymi oboma polami). Reguła XOR jest bezwzględnie egzekwowana przez `WatchersService` (`validateWatcherState`). Jeżeli zespół potwierdzi brak niezgodnych rekordów, XOR `CHECK` może zostać dodany w przyszłej migracji.

### 2.3 Procedura migracji Prisma 7.10.1
1. Edycja `apps/api/prisma/schema.prisma` (wyłącznie 4 pola w modelu `Watcher`).
2. Wygenerowanie migracji `apps/api/prisma/migrations/<timestamp>_add_watcher_ai_config/migration.sql` przez `prisma migrate dev --create-only --name add_watcher_ai_config`, dopisanie bloków `CHECK`, następnie zastosowanie i odtworzenie klienta (`prisma migrate dev` / `prisma migrate deploy` + `prisma generate`).
3. Migracja jest w pełni **addytywna** — istniejące wiersze w `watchers` otrzymują bezpieczne wartości domyślne bez utraty danych.
4. Na czystej bazie `prisma migrate deploy` odtwarza `users`, `refresh_tokens` i `watchers` (z nowymi kolumnami AI, indeksami i `CHECK` constraints) oraz jest idempotentne.

---

## 3. Wspólne kontrakty (`packages/shared/src/watchers.ts`)

W celu zachowania pełnej spójności z [specs/watchers/spec.md](./specs/watchers/spec.md) (`REQ-WATCHERS-01`) stosujemy nazwy `Watcher`, `CreateWatcherRequest`, `UpdateWatcherRequest`, `WatchersFilterParams` oraz `WATCHER_SEARCH_URL_MAX_LENGTH`, a dodatkowo eksportujemy pomocniczy typ `WatcherSearchMode = 'query' | 'searchUrl'`.

> **Build dualny CJS + ESM:** w `packages/shared/src/index.ts` dodajemy `export * from './watchers.js';` (z rozszerzeniem `.js`, identycznie jak `./auth.js` i `./api-error.js`). W `watchers.ts` używamy **wyłącznie** importu typowego `import type { Platform } from './index.js';` — TypeScript usuwa go przy kompilacji, dzięki czemu nie powstaje żaden cykl runtime.

### 3.1 Stałe i wartości domyślne

```ts
import type { Platform } from './index.js';

export const WATCHER_NAME_MIN_LENGTH = 1;
export const WATCHER_NAME_MAX_LENGTH = 120;

export const WATCHER_QUERY_MIN_LENGTH = 2;
export const WATCHER_QUERY_MAX_LENGTH = 200;

export const WATCHER_SEARCH_URL_MAX_LENGTH = 2048;

export const WATCHER_PRICE_MIN = 0;
export const WATCHER_PRICE_MAX = 10_000_000;

export const WATCHER_AI_REQUIREMENTS_MAX_LENGTH = 2000;
export const WATCHER_AI_THRESHOLD_MIN = 0;
export const WATCHER_AI_THRESHOLD_MAX = 100;

export const WATCHER_DEFAULT_AI_MATCH_THRESHOLD = 75;
export const WATCHER_DEFAULT_AI_REVIEW_THRESHOLD = 45;
export const WATCHER_DEFAULT_AI_ANALYZE_IMAGES = false;
export const WATCHER_DEFAULT_IS_ACTIVE = true;

export const WATCHER_ALLOWED_SEARCH_HOSTS: Record<Platform, readonly string[]> = {
  OLX: ['olx.pl', 'www.olx.pl'],
  VINTED: ['vinted.pl', 'www.vinted.pl'],
};

export const WATCHER_SEARCH_URL_EXAMPLES: Record<Platform, string> = {
  OLX: 'https://www.olx.pl/oferty/q-iphone-13/',
  VINTED: 'https://www.vinted.pl/catalog?search_text=kurtka',
};
```

### 3.2 Typy kontraktów

```ts
export type WatcherSearchMode = 'query' | 'searchUrl';

export interface Watcher {
  id: string;
  name: string;
  platform: Platform;
  query: string | null;
  searchUrl: string | null;
  minPrice: number | null;
  maxPrice: number | null;
  aiRequirements: string | null;
  aiMatchThreshold: number;
  aiReviewThreshold: number;
  aiAnalyzeImages: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CreateWatcherRequest {
  name: string;
  platform: Platform;
  query?: string | null;
  searchUrl?: string | null;
  minPrice?: number | null;
  maxPrice?: number | null;
  aiRequirements?: string | null;
  aiMatchThreshold?: number;
  aiReviewThreshold?: number;
  aiAnalyzeImages?: boolean;
  isActive?: boolean;
}

export interface UpdateWatcherRequest {
  name?: string;
  platform?: Platform;
  query?: string | null;
  searchUrl?: string | null;
  minPrice?: number | null;
  maxPrice?: number | null;
  aiRequirements?: string | null;
  aiMatchThreshold?: number;
  aiReviewThreshold?: number;
  aiAnalyzeImages?: boolean;
  isActive?: boolean;
}

export interface WatchersFilterParams {
  platform?: Platform;
  isActive?: boolean;
}
```

### 3.3 Współdzielone helpery walidacyjne (bez zależności od Node/DOM)

Używamy standardowego globalnego `URL` (dostępnego zarówno w Node `v24`, jak i we wszystkich nowoczesnych przeglądarkach):

- `isValidWatcherSearchUrl(rawUrl: string, platform: Platform): boolean`
  1. Sprawdza `typeof rawUrl === 'string'`.
  2. `trimmed = rawUrl.trim()`. Jeśli `trimmed.length === 0 || trimmed.length > WATCHER_SEARCH_URL_MAX_LENGTH` -> `false`.
  3. Odrzuca niedrukowalne znaki kontrolne / białe znaki w środku (np. `[\u0000-\u001F\u007F]`).
  4. Parsuje przez `new URL(trimmed)` w `try/catch`.
  5. Wymaga `parsed.protocol === 'https:'`.
  6. Wymaga `parsed.username === '' && parsed.password === ''` (brak osadzonych danych logowania).
  7. Wymaga dokładnego dopasowania `parsed.hostname.toLowerCase()` do `WATCHER_ALLOWED_SEARCH_HOSTS[platform]` (eliminuje podszywania typu `olx.pl.evil.com`, `notolx.pl`, `www.vinted.pl.example.org`).
  8. Odrzuca niestandardowy port (`parsed.port !== ''`) — opcjonalne wzmocnienie dla SSRF (domyślny port HTTPS to `443`, dla którego `URL.port` zwraca `''`).
- `getWatcherSearchMode(watcher: Pick<Watcher, 'query' | 'searchUrl'>): WatcherSearchMode`
  - Zwraca `'searchUrl'`, jeśli `watcher.searchUrl !== null`, w przeciwnym razie `'query'`.

---

## 4. Backend (`apps/api/src/modules/watchers/`)

### 4.1 Struktura plików

```text
apps/api/src/modules/watchers/
├── dto/
│   ├── create-watcher.dto.ts
│   ├── update-watcher.dto.ts
│   ├── watcher-response.dto.ts
│   └── watchers-query.dto.ts
├── mappers/
│   └── watcher.mapper.ts
├── validators/
│   └── watcher-state.validator.ts
├── watchers.controller.ts
├── watchers.module.ts
├── watchers.service.ts
├── watcher-state.validator.spec.ts
├── watchers-dto.spec.ts
├── watchers.controller.spec.ts
└── watchers.service.spec.ts
```

Rejestracja:
- `apps/api/src/app.module.ts`: dodać `WatchersModule` do `imports`.
- `apps/api/src/swagger.ts`: dodać `.addTag('watchers', 'Price alert (watcher) configuration CRUD for authenticated users')`.

### 4.2 Kontrakty REST API (prefiks globalny `/api`)

Wszystkie endpointy są chronione `@UseGuards(JwtAuthGuard)` na poziomie klasy `WatchersController` oraz opatrzone `@ApiTags('watchers')` i `@ApiBearerAuth(SWAGGER_BEARER_SECURITY_NAME)`.

| Metoda | Ścieżka | Query / Body | Sukces | Błędy | Opis |
| --- | --- | --- | --- | --- | --- |
| `POST` | `/api/watchers` | `CreateWatcherDto` | `201 Created` (`WatcherResponseDto`) | `400`, `401` | Tworzy alert przypisany do `@CurrentUser().id` |
| `GET` | `/api/watchers` | `WatchersQueryDto` (`platform?`, `isActive?`) | `200 OK` (`WatcherResponseDto[]`) | `400`, `401` | Lista alertów użytkownika (`createdAt DESC, id DESC`) |
| `GET` | `/api/watchers/:id` | `:id` (`ParseUUIDPipe`) | `200 OK` (`WatcherResponseDto`) | `400`, `401`, `404` | Szczegóły pojedynczego alertu użytkownika |
| `PATCH` | `/api/watchers/:id` | `:id` (`ParseUUIDPipe`), `UpdateWatcherDto` | `200 OK` (`WatcherResponseDto`) | `400`, `401`, `404` | Częściowa aktualizacja (walidacja stanu wynikowego) |
| `DELETE` | `/api/watchers/:id` | `:id` (`ParseUUIDPipe`) | `204 No Content` | `400`, `401`, `404` | Trwałe usunięcie alertu użytkownika |

**Parametr ścieżki `:id`:** stosujemy `new ParseUUIDPipe()` (bez zawężania wyłącznie do wersji `4`), spójnie z ogólnym `UUID_PATTERN` w `JwtAuthGuard`. Odrzuca wartości typu `not-a-uuid`, `123`, `xyz` kodem `400 Bad Request`, a jednocześnie nie blokuje poprawnych UUID innych wersji, jeśli pojawią się np. w seedach.

### 4.3 Pułapki `class-transformer` i `class-validator` — jawne reguły

Globalny `ValidationPipe` w `apps/api/src/configure-app.ts` działa z `{ whitelist: true, forbidNonWhitelisted: true, transform: true }` (bez `enableImplicitConversion`). Z tego wynikają konkretne wymogi implementacyjne:

1. **Query param `isActive` (`WatchersQueryDto`):**
   - **ZAKAZ** używania `@Type(() => Boolean)` — w JS `Boolean('false') === true`!
   - Używamy jawnego `@Transform`:
     ```ts
     @Transform(({ value }: { value: unknown }) => {
       if (value === 'true') return true;
       if (value === 'false') return false;
       return value;
     })
     @IsOptional()
     @IsBoolean()
     isActive?: boolean;
     ```
     Dzięki temu `'true'` -> `true`, `'false'` -> `false`, brak parametru -> `undefined`, a wartości `'maybe'`, `'1'`, `'0'` czy `''` pozostają stringami i są odrzucane przez `@IsBoolean()` kodem `400 Bad Request`.
2. **Rozróżnienie `undefined` vs `null` w `UpdateWatcherDto` (`PATCH`):**
   - Dekorator `@IsOptional()` w `class-validator` pomija walidację zarówno dla `undefined`, jak i dla `null`.
   - Dla pól **opcjonalnych/nullable** (`query`, `searchUrl`, `minPrice`, `maxPrice`, `aiRequirements`) używamy `@IsOptional()` — pozwala to wysłać jawne `null` przy przełączaniu trybu wyszukiwania lub czyszczeniu wymagań/cen.
   - Dla pól **wymaganych/non-nullable** (`name`, `platform`, `aiMatchThreshold`, `aiReviewThreshold`, `aiAnalyzeImages`, `isActive`) używamy `@ValidateIf((_obj, value) => value !== undefined)` — wysłanie `{ name: null }` lub `{ isActive: null }` zostaje poprawnie odrzucone kodem `400 Bad Request`, podczas gdy pominięcie pola (`undefined`) nie zmienia jego wartości w bazie.
3. **Normalizacja tekstów (`@Transform`):**
   - `name`, `query`, `searchUrl`: `typeof value === 'string' ? value.trim() : value`. Po przycięciu pusty `name` nie przejdzie `@MinLength(1)`, a pusty `query` (np. `"   "`) nie przejdzie `@MinLength(2)`.
   - `aiRequirements`: jeśli `typeof value === 'string'`, to `const trimmed = value.trim(); return trimmed.length === 0 ? null : trimmed;` (normalizacja samych spacji do `null`, zgodnie z `REQ-WATCHERS-03`).
4. **Ceny i progi AI:** walidowane jako JSON liczby całkowite `@IsInt()`, `@Min(...)`, `@Max(...)` (brak niejawnej konwersji ze stringów i odrzucanie liczb zmiennoprzecinkowych typu `120.5`).
5. **Puste `PATCH` (`{}`):** akceptowane bez błędów (`200 OK` ze stanem wynikowym bez zmian, zgodnie z `REQ-WATCHERS-06`), o ile nie zawiera nieznanych pól (np. `userId`).

### 4.4 Dwuetapowa walidacja stanu wynikowego (`watcher-state.validator.ts`)

W `WatchersService` zarówno `create()`, jak i `update()` budują kompletny obiekt `WatcherCandidateState` i przekazują go do czystej funkcji `assertValidWatcherState(state)`:

- Dla **`POST`**: łączymy `CreateWatcherDto` z domyślnymi wartościami ze `@alert-cenowy/shared` (`aiMatchThreshold ?? 75`, `aiReviewThreshold ?? 45`, `aiAnalyzeImages ?? false`, `isActive ?? true`, `query ?? null`, `searchUrl ?? null`, `minPrice ?? null`, `maxPrice ?? null`, `aiRequirements ?? null`). Dzięki temu np. `{ aiMatchThreshold: 40 }` bez `aiReviewThreshold` jest porównywane z domyślnym `45` i odrzucane `400 Bad Request`.
- Dla **`PATCH`**: najpierw pobieramy istniejący rekord `findFirst({ where: { id, userId } })` (brak -> `NotFoundException('Watcher not found')`), a następnie nadpisujemy wyłącznie pola różne od `undefined` (`dto.field !== undefined ? dto.field : existing.field`).

Reguły sprawdzane przez `assertValidWatcherState(state)` (zbiera wszystkie naruszenia do tablicy i rzuca `BadRequestException(errors)` — angielskie komunikaty spójne z `class-validator`):
1. Dokładnie jeden tryb wyszukiwania:
   - oba `query` i `searchUrl` są `null` -> `'Either query or searchUrl must be provided'`,
   - oba `query` i `searchUrl` są różne od `null` -> `'Provide either query or searchUrl, not both'`.
2. Tryb `query` (`query !== null && searchUrl === null`):
   - jeśli `minPrice !== null && maxPrice !== null && minPrice > maxPrice` -> `'minPrice must be less than or equal to maxPrice'`.
3. Tryb `searchUrl` (`searchUrl !== null && query === null`):
   - jeśli `minPrice !== null || maxPrice !== null` -> `'minPrice and maxPrice are not allowed when searchUrl is provided'`,
   - jeśli `!isValidWatcherSearchUrl(searchUrl, state.platform)` -> `'searchUrl must be a valid https URL on an allowed host for the selected platform'`.
4. Progi AI:
   - jeśli `state.aiReviewThreshold > state.aiMatchThreshold` -> `'aiReviewThreshold must be less than or equal to aiMatchThreshold'`.

### 4.5 Bezpieczeństwo multi-tenant i obsługa wyścigów (DB)

- `userId` jest pobierany **wyłącznie** z `@CurrentUser() user: AuthUser` (ustawianego przez `JwtAuthGuard` po weryfikacji JWT i istnienia użytkownika).
- DTO nie posiadają pola `userId`, więc przekazanie `userId` w ciele żądania zwraca `400 Bad Request` (`forbidNonWhitelisted`).
- Wszystkie zapytania Prisma zawierają filtr `userId`:
  - `findAll`: `prisma.watcher.findMany({ where: { userId, ...(platform ? { platform } : {}), ...(isActive !== undefined ? { isActive } : {}) }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] })`.
  - `findOne`: `prisma.watcher.findFirst({ where: { id, userId } })` -> jeśli `null`, `throw new NotFoundException('Watcher not found')`.
  - `update`: `findFirst({ where: { id, userId } })` -> walidacja stanu wynikowego -> `prisma.watcher.update({ where: { id, userId }, data })`. Jeśli równoległe żądanie usunie rekord pomiędzy odczytem a zapisem, Prisma rzuci `P2025` — łapiemy ten kod błędu i mapujemy na `NotFoundException('Watcher not found')`.
  - `remove`: `const { count } = await prisma.watcher.deleteMany({ where: { id, userId } })` -> atomowe sprawdzenie i usunięcie w jednym zapytaniu; jeśli `count === 0`, `throw new NotFoundException('Watcher not found')`.
- `watcher.mapper.ts` jawnie mapuje pola Prisma do interfejsu `Watcher` (`createdAt.toISOString()`, `updatedAt.toISOString()`, **bez** zwracania `userId`).

### 4.6 Dokumentacja Swagger / OpenAPI (po angielsku)

- Tag `watchers` zarejestrowany w `apps/api/src/swagger.ts`.
- Wszystkie opisy `@ApiOperation`, `@ApiProperty`, `@ApiPropertyOptional`, `@ApiParam`, `@ApiQuery` oraz odpowiedzi (`200`, `201`, `204`, `400`, `401`, `404` z `ApiErrorResponseDto`) muszą być wyłącznie **po angielsku**.
- Przykładowe wartości w DTO są realistyczne, niesekretne i przechodzą własną walidację (np. `name: 'iPhone 13 128GB'`, `platform: 'OLX'`, `query: 'iphone 13'`, `searchUrl: 'https://www.olx.pl/oferty/q-iphone-13/'`, `aiMatchThreshold: 75`, `aiReviewThreshold: 45`).
- W `CreateWatcherDto` i `UpdateWatcherDto` używamy `@ApiPropertyOptional({ nullable: true, ... })` dla pól dopuszczających `null`, żeby OpenAPI wiernie oddawało kontrakt `PATCH`.

---

## 5. Frontend (`apps/web/src/features/watchers/`)

### 5.1 Minimalne rozszerzenia w warstwie wspólnej `apps/web/src/`

1. **`apps/web/src/lib/api/apiClient.ts`:**
   - Dodać metody skrótowe `patch<T>(path, body?, options?)` oraz `delete<T>(path, options?)` delegujące do istniejącego `executeRequest` (identyczny wzorzec jak `get` i `post`, pełne wsparcie *single-flight refresh* oraz `sessionEpoch`).
2. **`apps/web/src/lib/api/apiError.ts`:**
   - Rozszerzyć `ApiErrorContext` o `'watchers'`.
   - Obsłużyć `statusCode === 404` dla kontekstu `'watchers'` -> `i18n.t('errors.watcherNotFound')`.
   - Rozszerzyć `mapValidationMessageToPolish` o komunikaty specyficzne dla walidacji Watchers (m.in. `minPrice`, `maxPrice`, `searchUrl`, `query`, `aiMatchThreshold`, `aiReviewThreshold`, `aiRequirements`, `name`, `platform`, `isActive`) z czytelnym fallbackiem `errors.badRequest`.
3. **`apps/web/src/app/queryClient.ts`:**
   - Dodać klucze cache izolowane per `userId`:
     ```ts
     watchers: {
       all: (userId: string) => ['watchers', userId] as const,
       list: (userId: string, filters: WatchersFilterParams) =>
         [
           'watchers',
           userId,
           'list',
           {
             platform: filters.platform ?? null,
             isActive: filters.isActive ?? null,
           },
         ] as const,
       detail: (userId: string, id: string) =>
         ['watchers', userId, 'detail', id] as const,
     },
     ```
   - Normalizacja `undefined -> null` zapobiega duplikowaniu wpisów cache dla `{}` i `{ platform: undefined }`.
4. **`apps/web/src/features/dashboard/DashboardPage.tsx`:**
   - Zastąpić `<WatchersPlaceholder />` komponentem `<WatchersSection />` (i usunąć nieużywany `WatchersPlaceholder.tsx`).

### 5.2 Struktura plików `apps/web/src/features/watchers/`

```text
apps/web/src/features/watchers/
├── watchersApi.ts            # wywołania REST przez apiClient
├── useWatchers.ts            # TanStack Query: query + mutacje (create/update/toggle/delete)
├── useWatcherForm.ts         # TanStack Form + walidacja z @alert-cenowy/shared + builder payloadu
├── WatchersSection.tsx       # główna sekcja zastępująca placeholder na Dashboardzie
├── WatcherFilters.tsx        # filtry platforma / aktywność + reset
├── WatcherCard.tsx           # pojedyncza karta alertu + przełącznik isActive
├── WatcherFormDialog.tsx     # modal tworzenia / edycji (tryb Fraza / Gotowy link + sekcja AI)
├── DeleteWatcherDialog.tsx   # modal potwierdzenia usuwania (bez window.confirm)
└── *.spec.tsx                # testy Vitest + RTL
```

### 5.3 Przepływ danych, cache i mutacje

- **`watchersApi.ts`:** buduje query string przez `URLSearchParams` (wysyła `platform` tylko gdy zdefiniowana, `isActive` jako `'true'` / `'false'` tylko gdy `boolean`).
- **`useWatchersQuery(filters)`:** odczytuje `user` z `useAuth()`, ustawia `queryKey: queryKeys.watchers.list(user.id, filters)` oraz `enabled: Boolean(user?.id)`.
- **Mutacje (`create`, `update`, `toggle`, `delete`):**
  - W `onSuccess` wywołują `queryClient.invalidateQueries({ queryKey: queryKeys.watchers.all(userId) })` — odświeżają listę niezależnie od aktywnych filtrów (np. nowy alert `VINTED` lub wstrzymanie alertu w widoku „Aktywne” od razu daje spójny stan z PostgreSQL).
  - Nie wykonujemy agresywnych optymistycznych aktualizacji przełącznika `isActive` w MVP — podczas mutacji przełącznik dla **danego** alertu jest zablokowany (`disabled` + `aria-busy="true"`), co gwarantuje prostotę, brak wyścigów i zgodność z wymogiem `REQ-WEB-15` („w przypadku błędu API stan pozostaje zgodny z danymi serwera”).
- **Izolacja sesji:** w `AuthProvider.tsx` istniejące wywołania `queryClient.clear()` przy wylogowaniu, wygaśnięciu sesji i zmianie `user.id` współpracują z kluczami zawierającymi `user.id`.

### 5.4 Formularz tworzenia i edycji (`useWatcherForm.ts` + `WatcherFormDialog.tsx`)

- Wykorzystuje `@tanstack/react-form` oraz wyłącznie stałe i `isValidWatcherSearchUrl` z `@alert-cenowy/shared`.
- Jawny przełącznik trybu wyszukiwania (`radiogroup` / dwa przyciski `role="radio"` z `aria-checked`):
  - **`query` („Fraza i ceny”):** pola `query` (wymagane, `2..200`), opcjonalne `minPrice`, `maxPrice` (liczby całkowite `0..10_000_000`, `minPrice <= maxPrice`).
  - **`searchUrl` („Gotowy link”):** pole `searchUrl` z dynamicznym placeholderem/podpowiedzią `WATCHER_SEARCH_URL_EXAMPLES[platform]`, walidowane przez `isValidWatcherSearchUrl(value, platform)`.
- Opcjonalna sekcja konfiguracji AI:
  - `aiRequirements` (`textarea`, max `2000`, puste -> `null`),
  - `aiMatchThreshold` (domyślnie `75`, `0..100`),
  - `aiReviewThreshold` (domyślnie `45`, `0..100`, `<= aiMatchThreshold`),
  - `aiAnalyzeImages` (checkbox/switch, domyślnie `false`).
- `isActive` (domyślnie `true` przy tworzeniu).
- **Budowanie payloadu przy zapisie:**
  - Dla **`POST`**: wysyłamy tylko pola aktywnego trybu (w trybie `query` pomijamy `searchUrl`; w trybie `searchUrl` pomijamy `query`, `minPrice`, `maxPrice`).
  - Dla **`PATCH`**: jeśli tryb wynikowy to `'searchUrl'`, zawsze dołączamy `query: null, minPrice: null, maxPrice: null` (jeśli poprzednio były ustawione lub nastąpiła zmiana trybu); jeśli tryb wynikowy to `'query'`, dołączamy `searchUrl: null`. Dzięki temu przełączenie trybu spełnia `REQ-WATCHERS-06` i `REQ-WEB-14` w jednym atomowym żądaniu `PATCH`.
  - Przekazanie pustych pól `minPrice`/`maxPrice`/`aiRequirements` w `PATCH` mapujemy na jawne `null`, aby użytkownik mógł je wyczyścić.
- **Zachowanie błędów i blokady:**
  - Podczas `isPending` przycisk zapisu jest zablokowany (ochrona przed podwójnym wysłaniem).
  - Po błędzie API formularz pozostaje otwarty z danymi użytkownika, wyświetla czytelny komunikat w `role="alert"` i odblokowuje zapis.
  - Po sukcesie (`201`/`200`) dialog się zamyka, a sekcja wyświetla krótkie potwierdzenie (`role="status"`).

### 5.5 Klucze `i18next` (`apps/web/src/i18n/locales/pl.json`)

Zastępujemy dotychczasowe klucze placeholder w gałęzi `watchers` kompletnym słownikiem (typy aktualizują się automatycznie przez `i18next.d.ts`):
- `watchers.title` („Twoje alerty”), `watchers.subtitle`, `watchers.addButton` („Dodaj alert”), `watchers.addFirstButton` („Dodaj pierwszy alert”),
- `watchers.filters.*` (etykiety platformy i statusu, opcje Wszystkie/OLX/Vinted oraz Wszystkie/Aktywne/Wstrzymane, „Wyczyść filtry”),
- `watchers.empty.*` (oddzielne teksty dla braku jakichkolwiek alertów i braku wyników po filtrach),
- `watchers.status.*` („Aktywny”, „Wstrzymany”), `watchers.card.*` (etykiety trybu, zakresu cen, progów AI, analizy zdjęć, przyciski „Edytuj”, „Usuń”, etykieta przełącznika aktywności),
- `watchers.form.*` (tytuły tworzenia/edycji, etykiety pól, tryby „Fraza i ceny” / „Gotowy link”, podpowiedzi domeny, sekcja AI, komunikaty walidacji klienta, przyciski „Zapisz alert” / „Zapisz zmiany” / „Anuluj”),
- `watchers.deleteDialog.*` (tytuł, opis z nazwą alertu, „Anuluj”, „Usuń alert”),
- `watchers.feedback.*` (utworzono / zaktualizowano / wstrzymano / wznowiono / usunięto),
- `errors.watcherNotFound` oraz `errors.validation.*` dla pól Watchers.

Usuwamy z `pl.json` stare teksty zawierające „Etap 5 — wkrótce”.

### 5.6 Dostępność (a11y), bezpieczeństwo renderowania i RWD

- **Modale (`WatcherFormDialog`, `DeleteWatcherDialog`):** `role="dialog"`, `aria-modal="true"`, `aria-labelledby`, obsługa `Escape` do zamknięcia, automatyczny fokus na pierwszym interaktywnym elemencie przy otwarciu i przywrócenie fokusu na przycisk wywołujący po zamknięciu.
- **Przełącznik `isActive`:** natywny `<button type="button" role="switch" aria-checked={watcher.isActive} aria-label={...}>` z widocznym stanem tekstowym („Aktywny” / „Wstrzymany”) — informacja nigdy nie jest przekazywana samym kolorem.
- **Formularz:** każde pole ma jawny `<label htmlFor>`, komunikaty błędów są powiązane przez `aria-invalid` + `aria-describedby` + `role="alert"`.
- **Bezpieczeństwo linku `searchUrl` w `WatcherCard`:** renderujemy `<a href={watcher.searchUrl} target="_blank" rel="noopener noreferrer">` wyłącznie wtedy, gdy `isValidWatcherSearchUrl(watcher.searchUrl, watcher.platform)` zwraca `true` (ochrona w głąb przed nieoczekiwanymi schematami `javascript:`).
- **RWD (`375px` i `1280px+`):** klasy `min-w-0`, `break-all` / `break-words` dla długich `searchUrl` i `aiRequirements`, elastyczny `flex-wrap` / `grid-cols-1 sm:grid-cols-2` dla filtrów i pól cen/progów — brak poziomego przewijania (`overflow-x`).

---

## 6. Strategia testów

| Warstwa | Narzędzie | Zakres |
| --- | --- | --- |
| **Shared unit** | Jest (`packages/shared/src/watchers.spec.ts`) | Wartości stałych i domyślnych; `isValidWatcherSearchUrl` (poprawne `olx.pl`/`www.olx.pl`/`vinted.pl`/`www.vinted.pl`, krzyżowa niezgodność platformy, `http://`, `javascript:`, `user:pass@`, port niestandardowy, domeny podszywające `olx.pl.evil.com`/`notolx.pl`, normalizacja wielkości liter hosta, przekroczenie długości, puste/białe znaki); `getWatcherSearchMode`. |
| **Backend unit** | Jest (`apps/api/src/modules/watchers/*.spec.ts`) | `watcher-state.validator` (wszystkie reguły XOR, cen, URL, progów AI), `watcher.mapper`, walidacja DTO (`plainToInstance` + `validate` + `ValidationPipe`: query `isActive` `'true'`/`'false'`/`'maybe'`, odrzucenie `userId` i `name: null` w `PATCH`, akceptacja jawnego `null` dla pól nullable, trim/normalizacja `aiRequirements`), `WatchersService` (domyślne wartości, `PATCH` merge i przełączenie trybu, `P2025` -> `404`, `deleteMany` `count === 0` -> `404`), `WatchersController`. |
| **Backend API E2E** | Jest + Supertest (`apps/api/test/watchers.e2e-spec.ts`) | Prawdziwy PostgreSQL po migracji Etapu 5: pełny CRUD (`POST`/`GET`/`GET :id`/`PATCH`/`DELETE`), filtrowanie (`platform`, `isActive`), błędy `400` (nieznane pola, zły UUID, nieprawidłowe filtry, sprzeczny stan wynikowy `PATCH`), `401` bez/z błędnym tokenem, **izolacja multi-tenant z 2 użytkownikami** (lista nie zawiera cudzych alertów; `GET`/`PATCH`/`DELETE` cudzego alertu zwracają `404` w tym samym formacie co nieistniejący UUID), sprawdzenie `/api/docs-json` (tag `watchers`, 5 operacji, `bearer`, angielskie opisy). |
| **Frontend unit / component** | Vitest + RTL (`apps/web/src/features/watchers/*.spec.tsx`) | `WatchersSection` (ładowanie, empty state bez alertów, empty state po filtrach + reset, błąd + „Spróbuj ponownie”, brak tekstu „Etap 5 — wkrótce”), `WatcherFormDialog` (oba tryby, walidacja klienta blokująca HTTP, przełączenie trybu wysyłające jawne `null` w `PATCH`, zachowanie danych przy błędzie API), `WatcherCard` (toggle `isActive` sukces i błąd, bezpieczny link `searchUrl`), `DeleteWatcherDialog` (anulowanie, `Escape`, potwierdzenie), `watchersApi`. |
| **Playwright E2E** | Playwright (`e2e/`) | Chromium: rejestracja Użytkownika A -> utworzenie alertu `OLX` (fraza + ceny) i `VINTED` (`searchUrl` + konfiguracja AI) -> filtrowanie -> toggle `isActive` -> edycja i przełączenie trybu -> przeładowanie strony (trwałość w PostgreSQL) -> anulowanie i potwierdzenie usunięcia -> wylogowanie -> logowanie jako Użytkownik B (brak wycieku danych Użytkownika A) -> sprawdzenie braku poziomego scrolla na `375x812` i `1280x720`. |

---

## 7. Zatwierdzone decyzje architektoniczne i ryzyka

### Zatwierdzone decyzje użytkownika
1. **Progi pewności AI:** skala całkowita `0–100` (`aiMatchThreshold = 75`, `aiReviewThreshold = 45`). **Uwaga na Etap 8:** ocena pewności AI musi być wykonywana przez **odseparowanego agenta**, który nie zna drogi rozumowania agenta generującego opis/analizę.
2. **Domyślne `aiAnalyzeImages`:** `false` — zdjęcia są nieistotne, domyślnie analizowany jest wyłącznie opis oferty.
3. **`minPrice`/`maxPrice` w trybie `searchUrl`:** zabronione (`null` / `400 Bad Request`), aby uniknąć konfliktu z filtrami cenowymi w samym linku.
4. **Allowlista domen:** wyłącznie polskie hosty (`olx.pl`, `www.olx.pl`, `vinted.pl`, `www.vinted.pl`).
5. **Umiejscowienie w UI:** osadzone bezpośrednio w Dashboardzie `/` (w miejscu `WatchersPlaceholder.tsx`), **bez** osobnej trasy `/watchers`.
6. **Limit liczby alertów per użytkownik:** brak sztucznego limitu w Etapie 5.

### Główne ryzyka techniczne i mitygacja
- **Pułapka `@Type(() => Boolean)` w `class-transformer`:** zamienia `'false'` na `true` -> zmitygowana dedykowanym `@Transform` akceptującym wyłącznie `'true'` / `'false'`.
- **Pułapka `@IsOptional()` przy `PATCH` z `null`:** niejawnie przepuszcza `null` dla pól wymaganych -> zmitygowana użyciem `@ValidateIf((_, v) => v !== undefined)` dla pól non-nullable.
- **Wyścig przy `PATCH` (równoległy `DELETE`):** `findFirst` + `update` mogłoby zwrócić `500` na `P2025` -> zmitygowana przechwytaniem `P2025` i mapowaniem na `404 Not Found` (a dla `DELETE` użyciem atomowego `deleteMany`).
- **Istniejące starsze wiersze `watchers` w bazie deweloperskiej:** brak `CHECK` XOR w migracji SQL zapobiega zablokowaniu `prisma migrate deploy`; zakresowe `CHECK` cen i progów AI pozostają kompatybilne z wartościami domyślnymi.
- **Cykl importów w `@alert-cenowy/shared` (dual CJS+ESM):** `watchers.ts` importuje `Platform` wyłącznie jako `import type`, a `index.ts` re-eksportuje `./watchers.js` (zero zależności runtime między plikami).
- **Równoległe odświeżanie sesji (401) i mutacje Watchers:** użycie istniejącego `apiClient` z *single-flight refresh* oraz `sessionEpoch` eliminuje wielokrotne rotacje tokena refresh i przecieki stanu po wylogowaniu.

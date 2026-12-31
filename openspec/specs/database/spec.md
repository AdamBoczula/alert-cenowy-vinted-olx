# Database — Baseline Specification

## Domain

Local PostgreSQL environment in Docker Compose, relational core schema (`User` + `Watcher`), reproducible Prisma `7.10.1` migrations, and database configuration security for `@alert-cenowy/api`.

## Requirements

### REQ-DB-01: Local PostgreSQL Environment in Docker Compose
The repository must provide a `docker-compose.yml` configuration that runs a local **PostgreSQL** instance with a persistent data volume, container health verification (`healthcheck`), and parameters injected via environment variables (without hardcoding production secrets in code).

#### Scenario: PostgreSQL container startup and readiness
- **GIVEN** Docker Engine and Docker Compose are installed on the host and the user has a local `.env` based on `.env.example`
- **WHEN** the user starts the database service from `docker-compose.yml`
- **THEN** the PostgreSQL container starts and transitions to `healthy` according to the defined `healthcheck`
- **AND** the database listens only on the configured local port

#### Scenario: Data persistence across container restart
- **GIVEN** the PostgreSQL container is running and contains saved records (e.g. a user and an assigned `Watcher`)
- **WHEN** the database container is stopped and started again without removing the volume
- **THEN** once it reaches `healthy` again, all previously saved records still exist and remain consistent

### REQ-DB-02: `User` Model (prepared for Stage 4)
The initial migration must create the `User` model/table storing:
- unique user identifier (`id`),
- unique email address (`email`),
- text field for a secure password hash (`passwordHash`) — never storing plaintext passwords,
- creation (`createdAt`) and last update (`updatedAt`) timestamps.

#### Scenario: Successful user creation
- **GIVEN** the initial migration has been applied to the database
- **WHEN** a new `User` record is stored with a valid, unused `email` and `passwordHash`
- **THEN** the record is persisted with automatically assigned unique `id`, `createdAt`, and `updatedAt`

#### Scenario: Reject duplicate email address
- **GIVEN** a `User` with a given `email` already exists in the `User` table
- **WHEN** another `User` record is inserted with the same `email`
- **THEN** the database and Prisma reject the operation with a uniqueness constraint error (`UNIQUE`)
- **AND** the existing `User` record remains unchanged

### REQ-DB-03: Model `Watcher` i relacja `1:N` do `User` (zaktualizowany o Etap 5)
Bazowe wymaganie `REQ-DB-03` pozostaje w mocy (klucz obcy `userId` z `onDelete: Cascade`, `name`, `platform` ograniczona do `OLX` / `VINTED`, opcjonalne `query`, `searchUrl`, `minPrice`, `maxPrice`, `isActive` domyślnie `true`, znaczniki `createdAt` i `updatedAt`, brak `Listing` i `PriceHistory`), a dodatkowo model `Watcher` zawiera pola konfiguracji AI zdefiniowane w `REQ-DB-08`:
- `aiRequirements` (`String?`, `@map("ai_requirements")`),
- `aiMatchThreshold` (`Int`, `@default(75)`, `@map("ai_match_threshold")`),
- `aiReviewThreshold` (`Int`, `@default(45)`, `@map("ai_review_threshold")`),
- `aiAnalyzeImages` (`Boolean`, `@default(false)`, `@map("ai_analyze_images")`).

Istniejące indeksy złożone `@@index([userId, isActive])` oraz `@@index([userId, platform])` zostają zachowane w celu efektywnego filtrowania listy `GET /api/watchers` per użytkownik.

#### Scenariusz: Zapis i odczyt rozszerzonego modelu `Watcher` z polami AI
- **GIVEN** migracje Etapu 5 zostały zastosowane i istnieje rekord `User`
- **WHEN** tworzony jest rekord `Watcher` z własnymi wartościami `aiRequirements`, `aiMatchThreshold`, `aiReviewThreshold` oraz `aiAnalyzeImages`
- **THEN** wszystkie pola zostają trwale zapisane i poprawnie zwrócone przy odczycie z warunkiem `userId`
- **AND** usunięcie użytkownika nadal kaskadowo usuwa wszystkie powiązane rekordy `Watcher`

### REQ-DB-04: Cascading Deletes and Indexes for Multi-Tenant Isolation
The database schema must:
- cascade-delete `Watcher` records when their owner `User` is deleted (`onDelete: Cascade`), without affecting any other user's data,
- define index(es) supporting efficient filtering by `userId` (in particular listing a user's alerts, active alerts, and alerts per platform).

#### Scenario: Cascade deletion of alerts when deleting a user
- **GIVEN** `User A` (with 2 `Watcher` records) and `User B` (with 1 `Watcher` record) exist in the database
- **WHEN** `User A` is deleted from the database
- **THEN** both `Watcher` records belonging to `User A` are deleted automatically
- **AND** `User B` and their `Watcher` remain untouched

### REQ-DB-05: Reproducible Migrations and Prisma `7.10.1` Integration with NestJS
Projekt wykorzystuje spójną linię wersji **Prisma `7.10.1`** (`prisma`, `@prisma/client`, `@prisma/adapter-pg` + `pg`) oraz zapewnia:
- zatwierdzone w repozytorium pliki migracji (migrację początkową Etapu 3 oraz migrację Etapu 4 dodającą `RefreshToken`), które odtwarzają identyczny schemat na czystej bazie danych,
- serwis `PrismaService` zarejestrowany w `@alert-cenowy/api`, który zarządza połączeniem przez adapter sterownika PostgreSQL i zwalnia połączenia przy zamknięciu aplikacji.

#### Scenariusz: Odtworzenie pełnego schematu na czystej bazie danych
- **GIVEN** uruchomiona jest czysta, pusta baza PostgreSQL zgodna z `DATABASE_URL`
- **WHEN** zastosowane zostają zatwierdzone migracje Prisma (np. `prisma migrate deploy`)
- **THEN** polecenie kończy się sukcesem i tworzy tabele dla modeli `User`, `Watcher` oraz `RefreshToken`, typ enum dla platformy, klucze obce `ON DELETE CASCADE`, ograniczenia unikalności (`User.email`, `RefreshToken.tokenHash`) oraz zdefiniowane indeksy
- **AND** ponowne uruchomienie migracji nie wykonuje żadnych dodatkowych zmian (idempotentność)

#### Scenariusz: Brak przedwczesnych modeli z przyszłych etapów
- **GIVEN** wszystkie zatwierdzone migracje Etapów 3–4 zostały zastosowane na czystej bazie
- **WHEN** sprawdzane są tabele domenowe w schemacie
- **THEN** istnieją wyłącznie tabele wymagane dla `User`, `Watcher` oraz `RefreshToken` (oraz tabela historii migracji Prisma)
- **AND** tabele `Listing` oraz `PriceHistory` nadal nie istnieją

### REQ-DB-06: Configuration Security and No Secret Leakage
Database connection configuration must comply with repository security rules:
- the real `.env` file stays ignored by `.gitignore` and is never committed,
- the repository includes `.env.example` documenting required variables using non-production placeholders only,
- the application and error logs never print the password or full `DATABASE_URL` containing credentials.

#### Scenario: Verify `.env.example` and `.gitignore`
- **GIVEN** a developer clones the repository
- **WHEN** inspecting `.gitignore` and `.env.example`
- **THEN** `.env` is covered by an ignore rule in `.gitignore`
- **AND** `.env.example` defines all variables required to start PostgreSQL and connect the API without any real passwords, tokens, or production keys

#### Scenario: No sensitive data in connection errors
- **GIVEN** `@alert-cenowy/api` is configured with a `DATABASE_URL` containing a password and cannot connect to the database
- **WHEN** a connectivity check or database operation fails
- **THEN** HTTP responses returned to clients contain no password, username, or full `DATABASE_URL`

### REQ-DB-07: Model `RefreshToken` i relacja `1:N` do `User`
Migracja Etapu 4 musi dodać model/tabelę `RefreshToken` (powiązaną relacją `1:N` z `User`) służącą do bezpiecznego zarządzania sesjami i wykrywania ponownego użycia zrotowanych tokenów:
- unikalny identyfikator (`id`),
- wymagany klucz obcy `userId` wskazujący na `User.id` z **`onDelete: Cascade`**,
- unikalne pole przechowujące wyłącznie **hash** tokena (`tokenHash`, ograniczenie `UNIQUE`) — nigdy jawnego JWT,
- data wygaśnięcia (`expiresAt`),
- opcjonalna data unieważnienia (`revokedAt`, domyślnie `null`),
- opcjonalne pole/znacznik powiązania rotacji (np. `replacedById` lub równoznaczny znacznik zastąpienia) pozwalający odróżnić token unieważniony przez rotację od zwykłego wylogowania,
- znacznik czasu utworzenia (`createdAt`),
- indeks(y) wspierające wyszukiwanie i unieważnianie aktywnych tokenów per użytkownik (w szczególności po `userId` / `expiresAt`).

#### Scenariusz: Zapisanie wielu refresh tokenów dla jednego użytkownika (wielosesyjność)
- **GIVEN** w bazie istnieje rekord `User`
- **WHEN** dodawane są dwa rekordy `RefreshToken` z tym samym `userId` i różnymi `tokenHash`
- **THEN** oba rekordy zostają zapisane z domyślnym `revokedAt = null` i automatycznym `createdAt`

#### Scenariusz: Odrzucenie duplikatu `tokenHash`
- **GIVEN** w bazie istnieje rekord `RefreshToken` z określonym `tokenHash`
- **WHEN** podejmowana jest próba zapisania kolejnego rekordu z tym samym `tokenHash`
- **THEN** baza danych i Prisma odrzucają operację błędem ograniczenia unikalności (`UNIQUE`)

#### Scenariusz: Odrzucenie `RefreshToken` dla nieistniejącego użytkownika
- **GIVEN** w bazie nie istnieje `User` o identyfikatorze `missingUserId`
- **WHEN** podejmowana jest próba zapisania rekordu `RefreshToken` z `userId = missingUserId`
- **THEN** baza danych i Prisma odrzucają operację błędem klucza obcego (`FOREIGN KEY`)
- **AND** w tabeli nie powstaje osierocony rekord

#### Scenariusz: Kaskadowe usunięcie refresh tokenów przy usunięciu użytkownika
- **GIVEN** w bazie istnieją `User A` (z 2 rekordami `RefreshToken`) oraz `User B` (z 1 rekordem `RefreshToken`)
- **WHEN** `User A` zostaje usunięty z bazy danych
- **THEN** wszystkie rekordy `RefreshToken` należące do `User A` zostają automatycznie usunięte
- **AND** `User B` oraz jego `RefreshToken` pozostają nienaruszone

#### Scenariusz: Oznaczenie tokena jako unieważnionego w wyniku rotacji
- **GIVEN** istnieje aktywny rekord `RefreshToken_1` (`revokedAt = null`)
- **WHEN** w ramach rotacji tworzony jest `RefreshToken_2`, a `RefreshToken_1` jest oznaczany jako unieważniony i zastąpiony
- **THEN** `RefreshToken_1` ma ustawione `revokedAt` oraz wskazanie zastąpienia (np. `replacedById` wskazujący na `RefreshToken_2`)

### REQ-DB-08: Rozszerzenie modelu `Watcher` o konfigurację AI (migracja Etapu 5)
Kolejna migracja Prisma musi rozszerzyć istniejącą tabelę `watchers` o pola konfiguracji przyszłej klasyfikacji AI (przygotowane pod Etap 8 — kubełki *Pasuje* / *Do sprawdzenia* / *Odrzucone*), z zachowaniem pełnej kompatybilności wstecznej dla już istniejących rekordów:
- `aiRequirements` (`ai_requirements`, `TEXT`, opcjonalne / nullable, domyślnie `NULL`) — opcjonalne wymagania użytkownika w języku naturalnym,
- `aiMatchThreshold` (`ai_match_threshold`, `INTEGER`, wymagane, domyślnie `75`) — próg pewności AI (0–100) dla kubełka *Pasuje*,
- `aiReviewThreshold` (`ai_review_threshold`, `INTEGER`, wymagane, domyślnie `45`) — próg pewności AI (0–100) dla kubełka *Do sprawdzenia*,
- `aiAnalyzeImages` (`ai_analyze_images`, `BOOLEAN`, wymagane, domyślnie `false`) — przełącznik analizy zdjęć ofert przez AI.

Migracja obejmuje ograniczenia integralności `CHECK` na poziomie bazy (`min_price >= 0`, `max_price >= 0`, `min_price <= max_price`, zakresy `0..100` i `ai_review_threshold <= ai_match_threshold`).

Migracja Etapu 5 nadal **nie może** tworzyć tabel `Listing` ani `PriceHistory`.

#### Scenariusz: Addytywna migracja istniejących rekordów `Watcher`
- **GIVEN** w bazie danych zastosowano migracje z Etapów 3–4 i w tabeli `watchers` istnieje co najmniej jeden rekord `Watcher`
- **WHEN** uruchamiana jest nowa migracja Prisma z Etapu 5 (`prisma migrate deploy`)
- **THEN** migracja kończy się sukcesem bez utraty istniejących danych
- **AND** istniejący rekord `Watcher` otrzymuje wartości domyślne: `ai_requirements = NULL`, `ai_match_threshold = 75`, `ai_review_threshold = 45`, `ai_analyze_images = false`

#### Scenariusz: Idempotentne odtworzenie schematu na czystej bazie danych
- **GIVEN** uruchomiona jest czysta, pusta baza PostgreSQL
- **WHEN** wykonywane jest `prisma migrate deploy`
- **THEN** powstają wszystkie tabele z Etapów 3–4 (`users`, `refresh_tokens`, `watchers`) wraz z nowymi kolumnami AI w `watchers` oraz istniejącymi indeksami `(user_id, is_active)` i `(user_id, platform)`
- **AND** tabele `Listing` i `PriceHistory` nadal nie istnieją

#### Scenariusz: Brak nadmiarowych tabel z przyszłych etapów
- **GIVEN** migracja Etapu 5 została zastosowana
- **WHEN** sprawdzana jest lista tabel domenowych w schemacie bazy
- **THEN** nie ma tabel dla ogłoszeń (`Listing`), historii cen (`PriceHistory`) ani powiadomień

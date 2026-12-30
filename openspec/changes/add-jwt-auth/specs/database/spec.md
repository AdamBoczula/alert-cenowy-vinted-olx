# Database — Delta Spec

## ADDED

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

## MODIFIED

### REQ-DB-05: Reproducible Migrations and Prisma `7.10.1` Integration with NestJS
Projekt wykorzystuje spójną linię wersji **Prisma `7.10.1`** (`prisma`, `@prisma/client`, `@prisma/adapter-pg` + `pg`) oraz zapewnia:
- zatwierdzone w repozytorium pliki migracji (migrację początkową Etapu 3 oraz migrację Etapu 4 dodającą `RefreshToken`), które odtwarzają identyczny schemat na czystej bazie danych,
- serwis `PrismaService` zarejestrowany w `@alert-cenowy/api`, który zarządza połączeniem przez adapter sterownika PostgreSQL i zwalnia połączenia przy zamknięciu aplikacji.

*(Zmiana względem specyfikacji bazowej: rozszerzenie listy wymaganych tabel domenowych o `RefreshToken` z Etapu 4; nadal brak modeli `Listing` i `PriceHistory`.)*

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

## REMOVED
*(brak usuniętych wymagań)*

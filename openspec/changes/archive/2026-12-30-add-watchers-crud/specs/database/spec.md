# Database — Delta Spec

Delta względem bazowej specyfikacji [openspec/specs/database/spec.md](../../../../specs/database/spec.md).

## ADDED

### REQ-DB-08: Rozszerzenie modelu `Watcher` o konfigurację AI (migracja Etapu 5)
Kolejna migracja Prisma musi rozszerzyć istniejącą tabelę `watchers` o pola konfiguracji przyszłej klasyfikacji AI (przygotowane pod Etap 8 — kubełki *Pasuje* / *Do sprawdzenia* / *Odrzucone*), z zachowaniem pełnej kompatybilności wstecznej dla już istniejących rekordów:
- `aiRequirements` (`ai_requirements`, `TEXT`, opcjonalne / nullable, domyślnie `NULL`) — opcjonalne wymagania użytkownika w języku naturalnym,
- `aiMatchThreshold` (`ai_match_threshold`, `INTEGER`, wymagane, domyślnie `75`) — próg pewności AI (0–100) dla kubełka *Pasuje*,
- `aiReviewThreshold` (`ai_review_threshold`, `INTEGER`, wymagane, domyślnie `45`) — próg pewności AI (0–100) dla kubełka *Do sprawdzenia*,
- `aiAnalyzeImages` (`ai_analyze_images`, `BOOLEAN`, wymagane, domyślnie `false`) — przełącznik analizy zdjęć ofert przez AI.

Migracja może dodatkowo dodać ograniczenia integralności na poziomie bazy (np. `CHECK` dla `min_price >= 0`, `max_price >= 0`, `min_price <= max_price`, zakresów `0..100` i `ai_review_threshold <= ai_match_threshold`), jeśli jest to spójne z dotychczasową konwencją migracji Prisma w repozytorium (szczegóły w `design.md`).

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

---

## MODIFIED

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

---

## REMOVED

Brak.

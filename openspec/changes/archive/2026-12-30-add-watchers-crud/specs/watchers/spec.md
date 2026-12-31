# Watchers — Delta Spec

## Domena

REST API zarządzania alertami cenowymi (`Watchers`) przypisanymi do zalogowanego użytkownika (`apps/api/src/modules/watchers/`), wspólne kontrakty i stałe walidacyjne w `@alert-cenowy/shared`, izolacja multi-tenant oraz dokumentacja Swagger / OpenAPI (tag `watchers`).

Wszystkie endpointy działają pod globalnym prefiksem `/api`. Globalny `ValidationPipe` działa w trybie `whitelist: true`, `forbidNonWhitelisted: true`, `transform: true` — nieznane pola w ciele żądania lub parametrach zapytania zwracają `400 Bad Request`.

---

## ADDED

### REQ-WATCHERS-01: Wspólne kontrakty i stałe walidacyjne w `@alert-cenowy/shared`
Pakiet `@alert-cenowy/shared` udostępnia pojedyncze źródło prawdy dla kontraktów i reguł walidacyjnych domeny `watchers` (wykorzystywane zarówno przez `@alert-cenowy/api`, jak i `@alert-cenowy/web`):
- Typy: `Watcher`, `CreateWatcherRequest`, `UpdateWatcherRequest`, `WatchersFilterParams` (oraz ponowne użycie istniejącego `Platform = 'OLX' | 'VINTED'`).
- Stałe walidacyjne i wartości domyślne:
  - `WATCHER_NAME_MIN_LENGTH = 1`, `WATCHER_NAME_MAX_LENGTH = 120`,
  - `WATCHER_QUERY_MIN_LENGTH = 2`, `WATCHER_QUERY_MAX_LENGTH = 200`,
  - `WATCHER_SEARCH_URL_MAX_LENGTH = 2048`,
  - `WATCHER_PRICE_MIN = 0`, `WATCHER_PRICE_MAX = 10_000_000` (liczby całkowite w PLN),
  - `WATCHER_AI_REQUIREMENTS_MAX_LENGTH = 2000`,
  - `WATCHER_AI_THRESHOLD_MIN = 0`, `WATCHER_AI_THRESHOLD_MAX = 100`,
  - `WATCHER_DEFAULT_AI_MATCH_THRESHOLD = 75`,
  - `WATCHER_DEFAULT_AI_REVIEW_THRESHOLD = 45`,
  - `WATCHER_DEFAULT_AI_ANALYZE_IMAGES = false`,
  - `WATCHER_DEFAULT_IS_ACTIVE = true`,
  - Dozwolone hosty dla `searchUrl`:
    - `OLX`: `olx.pl`, `www.olx.pl`,
    - `VINTED`: `vinted.pl`, `www.vinted.pl`.
- Wspólna funkcja pomocnicza walidacji `searchUrl` względem `platform` (protokół `https:`, brak `username`/`password`, dokładne dopasowanie `hostname` w małych literach do listy dozwolonych hostów wybranej platformy).

#### Scenariusz: Spójna walidacja dozwolonej domeny `searchUrl`
- **GIVEN** pakiet `@alert-cenowy/shared` udostępnia helper walidacji `searchUrl`
- **WHEN** przekazywane są kolejno adresy `https://www.olx.pl/oferty/q-iphone/`, `https://olx.pl/elektronika/`, `https://www.vinted.pl/catalog?search_text=kurtka` oraz `https://vinted.pl/catalog`
- **THEN** helper akceptuje adresy OLX wyłącznie dla platformy `OLX`, a adresy Vinted wyłącznie dla platformy `VINTED`

#### Scenariusz: Odrzucenie niebezpiecznych i podszywających się adresów URL
- **GIVEN** użytkownik podaje `searchUrl` dla platformy `OLX` lub `VINTED`
- **WHEN** adres używa protokołu `http://`, `javascript:`, zawiera dane logowania (`https://user:pass@www.olx.pl/...`) albo podszywa się pod domenę (`https://olx.pl.evil.com/...`, `https://notolx.pl/...`, `https://www.vinted.pl.example.org/...`)
- **THEN** helper walidacji odrzuca adres jako niepoprawny

---

### REQ-WATCHERS-02: Uwierzytelnienie i izolacja multi-tenant wszystkich endpointów `/api/watchers`
Wszystkie endpointy `/api/watchers` i `/api/watchers/:id` są chronione przez `JwtAuthGuard` i wykorzystują dekorator `@CurrentUser()` do odczytu `userId` zalogowanego użytkownika.
- Brak nagłówka `Authorization: Bearer <token>`, niepoprawny podpis lub wygasły token zwraca `401 Unauthorized`.
- `userId` nigdy nie jest przyjmowane z ciała żądania ani z query string (przekazanie `userId` w body zwraca `400 Bad Request` dzięki `forbidNonWhitelisted`).
- Dostęp (`GET`), modyfikacja (`PATCH`) lub usunięcie (`DELETE`) alertu należącego do innego użytkownika zwraca **`404 Not Found`** (identyczną odpowiedź jak dla nieistniejącego ID, bez ujawniania faktu istnienia zasobu).
- Niepoprawny format UUID parametru `:id` zwraca **`400 Bad Request`**.

#### Scenariusz: Odmowa dostępu bez tokena JWT
- **GIVEN** niezalogowany klient nie przekazuje poprawnego nagłówka `Authorization: Bearer <accessToken>`
- **WHEN** wysyła dowolne żądanie do `GET /api/watchers`, `POST /api/watchers`, `GET /api/watchers/:id`, `PATCH /api/watchers/:id` lub `DELETE /api/watchers/:id`
- **THEN** serwer odpowiada `401 Unauthorized`
- **AND** żadne dane nie są odczytywane ani modyfikowane

#### Scenariusz: Próba odczytu, edycji lub usunięcia cudzego Watchera zwraca `404`
- **GIVEN** Użytkownik A posiada Watcher `watcherA`, a Użytkownik B jest poprawnie zalogowany
- **WHEN** Użytkownik B wysyła `GET /api/watchers/<watcherA.id>`, `PATCH /api/watchers/<watcherA.id>` lub `DELETE /api/watchers/<watcherA.id>`
- **THEN** serwer odpowiada `404 Not Found` (taki sam format odpowiedzi jak dla losowego nieistniejącego UUID)
- **AND** rekord `watcherA` pozostaje niezmieniony w bazie danych

#### Scenariusz: Odrzucenie niepoprawnego UUID w parametrze `:id`
- **GIVEN** zalogowany użytkownik wysyła żądanie do `GET /api/watchers/not-a-uuid`, `PATCH /api/watchers/123` lub `DELETE /api/watchers/xyz`
- **WHEN** kontroler waliduje parametr ścieżki `:id`
- **THEN** serwer odpowiada `400 Bad Request`

#### Scenariusz: Odrzucenie próby nadpisania `userId` w ciele żądania
- **GIVEN** zalogowany Użytkownik A wysyła `POST /api/watchers` lub `PATCH /api/watchers/:id` zawierające pole `userId` należące do Użytkownika B
- **WHEN** globalny `ValidationPipe` waliduje żądanie
- **THEN** serwer odpowiada `400 Bad Request`
- **AND** żaden rekord nie jest tworzony ani modyfikowany

---

### REQ-WATCHERS-03: Tworzenie alertu (`POST /api/watchers`)
Endpoint `POST /api/watchers` tworzy nowy rekord `Watcher` przypisany do zalogowanego użytkownika i zwraca `201 Created` wraz z utworzonym obiektem `Watcher`.

Pola wejściowe i walidacja:
- `name` (wymagane): ciąg znaków po `trim()` o długości `1..120`.
- `platform` (wymagane): `'OLX'` lub `'VINTED'`.
- Tryb wyszukiwania (**dokładnie jeden z dwóch trybów**):
  1. **Tryb frazy:** `query` (po `trim()`, długość `2..200`), `searchUrl` niepodane lub `null`, opcjonalne `minPrice` i `maxPrice`.
  2. **Tryb gotowego linku:** `searchUrl` (po `trim()`, poprawny URL `https://`, długość `<= 2048`, domena zgodna z `platform`, bez danych logowania), `query` niepodane lub `null`, oraz `minPrice` i `maxPrice` niepodane lub `null`.
- `minPrice`, `maxPrice` (opcjonalne, tylko w trybie frazy): liczby całkowite z zakresu `0..10_000_000`; jeśli oba podane, musi zachodzić `minPrice <= maxPrice`.
- `aiRequirements` (opcjonalne): ciąg znaków o długości `<= 2000` (po `trim()` pusty string jest normalizowany do `null`).
- `aiMatchThreshold` (opcjonalne, domyślnie `75`): liczba całkowita w zakresie `0..100`.
- `aiReviewThreshold` (opcjonalne, domyślnie `45`): liczba całkowita w zakresie `0..100`.
- Musi zachodzić `aiReviewThreshold <= aiMatchThreshold` (również gdy jedno z pól jest podane, a drugie przyjmuje wartość domyślną!).
- `aiAnalyzeImages` (opcjonalne, domyślnie `false`): wartość logiczna `boolean`.
- `isActive` (opcjonalne, domyślnie `true`): wartość logiczna `boolean`.

Odpowiedź `Watcher` zawiera: `id`, `name`, `platform`, `query`, `searchUrl`, `minPrice`, `maxPrice`, `aiRequirements`, `aiMatchThreshold`, `aiReviewThreshold`, `aiAnalyzeImages`, `isActive`, `createdAt`, `updatedAt`.

#### Scenariusz: Utworzenie Watchera w trybie frazy z domyślnymi ustawieniami AI
- **GIVEN** zalogowany użytkownik wysyła `POST /api/watchers` z `{ name: "  iPhone 13  ", platform: "OLX", query: "  iphone 13 128gb ", minPrice: 1200, maxPrice: 2200 }`
- **WHEN** serwer waliduje i zapisuje rekord
- **THEN** zwraca `201 Created` z przyciętymi polami `name: "iPhone 13"` i `query: "iphone 13 128gb"`, `searchUrl: null`, `minPrice: 1200`, `maxPrice: 2200`, `aiRequirements: null`, `aiMatchThreshold: 75`, `aiReviewThreshold: 45`, `aiAnalyzeImages: false`, `isActive: true`

#### Scenariusz: Utworzenie Watchera w trybie gotowego linku (`searchUrl`) z konfiguracją AI
- **GIVEN** zalogowany użytkownik wysyła `POST /api/watchers` z `{ name: "Kurtka zimowa", platform: "VINTED", searchUrl: "https://www.vinted.pl/catalog?search_text=kurtka", aiRequirements: "Stan bardzo dobry, rozmiar M", aiMatchThreshold: 80, aiReviewThreshold: 50, aiAnalyzeImages: true }`
- **WHEN** serwer waliduje i zapisuje rekord
- **THEN** zwraca `201 Created` z `query: null`, `minPrice: null`, `maxPrice: null` oraz zapisaną konfiguracją AI (`aiMatchThreshold: 80`, `aiReviewThreshold: 50`, `aiAnalyzeImages: true`)

#### Scenariusz: Odrzucenie braku trybu wyszukiwania lub podania obu trybów naraz
- **GIVEN** zalogowany użytkownik wysyła `POST /api/watchers` bez `query` i bez `searchUrl` **albo** z niepustymi `query` i `searchUrl` jednocześnie
- **WHEN** serwer waliduje żądanie
- **THEN** odpowiada `400 Bad Request` z czytelnym komunikatem walidacyjnym

#### Scenariusz: Odrzucenie `minPrice > maxPrice` oraz cen ujemnych lub niecałkowitych
- **GIVEN** zalogowany użytkownik wysyła `POST /api/watchers` w trybie frazy z `minPrice: 500, maxPrice: 300`, `minPrice: -10` lub `maxPrice: 120.5`
- **WHEN** serwer waliduje żądanie
- **THEN** odpowiada `400 Bad Request`

#### Scenariusz: Odrzucenie `minPrice`/`maxPrice` w trybie gotowego linku (`searchUrl`)
- **GIVEN** zalogowany użytkownik wysyła `POST /api/watchers` z `searchUrl: "https://www.olx.pl/oferty/q-rower/"` oraz `maxPrice: 1500`
- **WHEN** serwer waliduje żądanie
- **THEN** odpowiada `400 Bad Request`

#### Scenariusz: Odrzucenie `searchUrl` niezgodnego z platformą lub z protokołem `http://`
- **GIVEN** zalogowany użytkownik wysyła `POST /api/watchers` z `platform: "OLX"` i `searchUrl: "https://www.vinted.pl/catalog"` **lub** z `searchUrl: "http://www.olx.pl/oferty/"`
- **WHEN** serwer waliduje żądanie
- **THEN** odpowiada `400 Bad Request`

#### Scenariusz: Odrzucenie niespójnych progów AI (również z wartością domyślną)
- **GIVEN** zalogowany użytkownik wysyła `POST /api/watchers` z `aiMatchThreshold: 40` (bez `aiReviewThreshold`, które domyślnie wynosi `45`) **albo** z `aiMatchThreshold: 50, aiReviewThreshold: 70` **albo** z progiem spoza `0..100`
- **WHEN** serwer waliduje żądanie
- **THEN** odpowiada `400 Bad Request`

#### Scenariusz: Normalizacja pustych `aiRequirements` do `null`
- **GIVEN** zalogowany użytkownik wysyła `POST /api/watchers` z poprawnymi polami i `aiRequirements: "   "`
- **WHEN** serwer przetwarza żądanie
- **THEN** zapisuje `aiRequirements: null` i zwraca `201 Created`

---

### REQ-WATCHERS-04: Pobieranie listy alertów (`GET /api/watchers`) z filtrowaniem
Endpoint `GET /api/watchers` zwraca tablicę alertów (`200 OK`) należących wyłącznie do zalogowanego użytkownika.
- Opcjonalne parametry query:
  - `platform`: `'OLX'` lub `'VINTED'`,
  - `isActive`: `'true'` lub `'false'` (transformowane do `boolean`).
- Niepoprawna wartość `platform` lub `isActive`, albo nieznany parametr query, zwraca `400 Bad Request`.
- Wyniki są sortowane deterministycznie od najnowszych (`createdAt DESC`, następnie `id DESC`).
- Jeśli użytkownik nie ma alertów lub żaden nie spełnia filtrów, endpoint zwraca `200 OK` z pustą tablicą `[]`.

#### Scenariusz: Lista alertów jest izolowana między użytkownikami
- **GIVEN** Użytkownik A ma 2 alerty (`OLX` aktywny, `VINTED` nieaktywny), a Użytkownik B ma 1 alert (`OLX` aktywny)
- **WHEN** Użytkownik A wywołuje `GET /api/watchers`
- **THEN** otrzymuje `200 OK` i wyłącznie swoje 2 alerty (bez alertu Użytkownika B)

#### Scenariusz: Filtrowanie listy po `platform` i `isActive`
- **GIVEN** zalogowany użytkownik ma alerty: `OLX` aktywny, `OLX` nieaktywny oraz `VINTED` aktywny
- **WHEN** wywołuje `GET /api/watchers?platform=OLX&isActive=true`
- **THEN** otrzymuje `200 OK` wyłącznie z aktywnym alertem `OLX`

#### Scenariusz: Pusta lista alertów
- **GIVEN** nowo zarejestrowany użytkownik nie ma żadnego Watchera
- **WHEN** wywołuje `GET /api/watchers`
- **THEN** otrzymuje `200 OK` z ciałem `[]`

#### Scenariusz: Odrzucenie niepoprawnego filtra w query string
- **GIVEN** zalogowany użytkownik wywołuje `GET /api/watchers?platform=ALLEGRO` **lub** `GET /api/watchers?isActive=maybe` **lub** `GET /api/watchers?unknown=1`
- **WHEN** serwer waliduje parametry query
- **THEN** odpowiada `400 Bad Request`

---

### REQ-WATCHERS-05: Pobieranie szczegółów alertu (`GET /api/watchers/:id`)
Endpoint `GET /api/watchers/:id` zwraca `200 OK` z pełnym obiektem `Watcher`, jeśli rekord istnieje i należy do zalogowanego użytkownika.

#### Scenariusz: Poprawne pobranie szczegółów własnego alertu
- **GIVEN** zalogowany użytkownik posiada Watcher `w1`
- **WHEN** wywołuje `GET /api/watchers/<w1.id>`
- **THEN** otrzymuje `200 OK` z aktualnymi danymi `w1`

#### Scenariusz: Nieistniejący identyfikator UUID
- **GIVEN** zalogowany użytkownik wywołuje `GET /api/watchers/<nieistniejące-uuid>`
- **WHEN** serwer wyszukuje rekord z warunkiem `{ id, userId }`
- **THEN** odpowiada `404 Not Found`

---

### REQ-WATCHERS-06: Częściowa aktualizacja alertu (`PATCH /api/watchers/:id`)
Endpoint `PATCH /api/watchers/:id` pozwala częściowo zaktualizować dowolny podzbiór edytowalnych pól Watchera (`name`, `platform`, `query`, `searchUrl`, `minPrice`, `maxPrice`, `aiRequirements`, `aiMatchThreshold`, `aiReviewThreshold`, `aiAnalyzeImages`, `isActive`) i zwraca `200 OK` ze zaktualizowanym obiektem `Watcher`.
- Wszystkie reguły spójności domenowej muszą być spełnione **dla stanu wynikowego** (po połączeniu obecnego stanu rekordu z polami przekazanymi w `PATCH`):
  - dokładnie jeden tryb wyszukiwania aktywny (`query` albo `searchUrl`),
  - w trybie `searchUrl` wynikowe `minPrice` oraz `maxPrice` muszą być `null`,
  - w trybie `query` wynikowe `minPrice <= maxPrice` (gdy oba są różne od `null`),
  - w trybie `searchUrl` wynikowy URL musi pasować do wynikowej platformy `platform`,
  - wynikowe `aiReviewThreshold <= aiMatchThreshold`.
- Zabrania się przesyłania pustego obiektu? Nie — jeśli body jest puste `{}`, serwer może zwrócić `200 OK` bez zmian albo `400 Bad Request`; przyjęto: **akceptacja bez zmian** (`200 OK` z niezmienionym rekordem) pod warunkiem braku nieznanych pól — nie wymaga specjalnych obejść, jeśli klient wyśle niezmieniony stan.

#### Scenariusz: Szybkie przełączenie statusu aktywności (`isActive`)
- **GIVEN** zalogowany użytkownik posiada aktywny Watcher `w1` (`isActive: true`)
- **WHEN** wysyła `PATCH /api/watchers/<w1.id>` z `{ isActive: false }`
- **THEN** serwer odpowiada `200 OK` z `isActive: false`, zachowując wszystkie pozostałe pola bez zmian

#### Scenariusz: Przełączenie trybu z frazy (`query`) na link (`searchUrl`)
- **GIVEN** Watcher `w1` ma `platform: "OLX"`, `query: "iphone"`, `minPrice: 1000`, `maxPrice: 2000`, `searchUrl: null`
- **WHEN** właściciel wysyła `PATCH /api/watchers/<w1.id>` z `{ query: null, minPrice: null, maxPrice: null, searchUrl: "https://www.olx.pl/oferty/q-iphone/" }`
- **THEN** serwer odpowiada `200 OK` z nowym trybem `searchUrl` i wyczyszczonymi polami `query`, `minPrice`, `maxPrice`

#### Scenariusz: Odrzucenie niekompletnego przełączenia trybu lub sprzecznego stanu wynikowego
- **GIVEN** Watcher `w1` ma `platform: "OLX"`, `query: "iphone"`, `minPrice: 1000`, `maxPrice: 2000`
- **WHEN** właściciel wysyła:
  - `{ searchUrl: "https://www.olx.pl/oferty/q-iphone/" }` (bez wyczyszczenia `query`/`minPrice`/`maxPrice`), **lub**
  - `{ minPrice: 2500 }` (powyżej obecnego `maxPrice: 2000`), **lub**
  - `{ query: null }` (brak jakiegokolwiek trybu wyszukiwania)
- **THEN** w każdym przypadku serwer odpowiada `400 Bad Request`
- **AND** stan `w1` w bazie pozostaje niezmieniony

#### Scenariusz: Odrzucenie zmiany platformy bez aktualizacji niezgodnego `searchUrl`
- **GIVEN** Watcher `w1` ma `platform: "OLX"` i `searchUrl: "https://www.olx.pl/oferty/q-rower/"`
- **WHEN** właściciel wysyła `PATCH /api/watchers/<w1.id>` z `{ platform: "VINTED" }`
- **THEN** serwer odpowiada `400 Bad Request` (ponieważ wynikowy `searchUrl` nie należy do domeny Vinted)

#### Scenariusz: Odrzucenie zmiany pojedynczego progu AI naruszającej kolejność progów
- **GIVEN** Watcher `w1` ma `aiMatchThreshold: 75` i `aiReviewThreshold: 45`
- **WHEN** właściciel wysyła `PATCH /api/watchers/<w1.id>` z `{ aiReviewThreshold: 80 }`
- **THEN** serwer odpowiada `400 Bad Request`

---

### REQ-WATCHERS-07: Usuwanie alertu (`DELETE /api/watchers/:id`)
Endpoint `DELETE /api/watchers/:id` trwale usuwa Watcher należący do zalogowanego użytkownika i zwraca `204 No Content` (bez ciała odpowiedzi).

#### Scenariusz: Poprawne usunięcie własnego alertu
- **GIVEN** zalogowany użytkownik posiada Watcher `w1`
- **WHEN** wysyła `DELETE /api/watchers/<w1.id>`
- **THEN** serwer odpowiada `204 No Content`
- **AND** kolejne żądanie `GET /api/watchers/<w1.id>` zwraca `404 Not Found`
- **AND** pozostałe alerty tego użytkownika i innych użytkowników pozostają nietknięte

---

### REQ-WATCHERS-08: Dokumentacja Swagger / OpenAPI (tag `watchers`, po angielsku)
Dokument OpenAPI generowany przez `@nestjs/swagger` (pod `/api/docs` i `/api/docs-json`) rejestruje nowy tag `watchers` i dokumentuje wszystkie 5 endpointów CRUD.
- Wszystkie tytuły, tagi, opisy `@ApiOperation`, `@ApiProperty`, `@ApiParam`, `@ApiQuery`, opisy odpowiedzi (`200`, `201`, `204`, `400`, `401`, `404`) oraz schematy muszą być napisane **po angielsku** (zgodnie z `AGENTS.md`).
- Wszystkie endpointy `watchers` deklarują wymaganie bezpieczeństwa `bearer` (`@ApiBearerAuth`).
- Przykładowe wartości w `@ApiProperty` są realistyczne, niesekretne i zgodne z regułami walidacji.

#### Scenariusz: Kompletność dokumentacji OpenAPI dla tagu `watchers`
- **GIVEN** aplikacja `@alert-cenowy/api` uruchamia się z włączonym Swaggerem (`SWAGGER_ENABLED`)
- **WHEN** pobierany jest dokument `/api/docs-json`
- **THEN** zawiera tag `watchers` z angielskim opisem oraz ścieżki `/api/watchers` (`GET`, `POST`) i `/api/watchers/{id}` (`GET`, `PATCH`, `DELETE`)
- **AND** każda operacja ma przypisane zabezpieczenie `bearer`, odpowiednie kody odpowiedzi i angielskie opisy bez polskich napisów

---

## MODIFIED

Brak (nowa domena).

## REMOVED

Brak.

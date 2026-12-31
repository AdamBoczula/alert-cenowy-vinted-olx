# Auth — Baseline Specification

## Domain

JWT-based user authentication (`accessToken` in JSON body + `refreshToken` in `HttpOnly` cookie), `argon2id` password hashing, refresh token rotation with reuse detection, multi-session logout, `JwtAuthGuard`, `@CurrentUser()`, CORS, and secret hygiene for `@alert-cenowy/api`.

## Requirements

### REQ-AUTH-01: Rejestracja użytkownika (`POST /api/auth/register`)
Aplikacja `@alert-cenowy/api` udostępnia publiczny endpoint `POST /api/auth/register` (pod globalnym prefiksem `/api`), który tworzy nowe konto użytkownika w tabeli `User` i od razu je loguje.
- Endpoint przyjmuje adres `email` oraz hasło `password`.
- Adres `email` jest normalizowany przed walidacją unikalności i zapisem: usuwane są białe znaki na początku i końcu (`trim`), a wielkość liter jest zamieniana na małe (`toLowerCase`).
- Hasło musi spełniać politykę długości NIST: od `8` do `128` znaków (typ tekstowy, bez wymuszania arbitralnych znaków specjalnych).
- Po poprawnym utworzeniu konta serwer zwraca HTTP `201 Created` z JSON body `{ user, accessToken }` (gdzie `user` zawiera wyłącznie `id`, `email`, `createdAt`, a body **nie zawiera** `refreshToken`, `passwordHash` ani `password`), ustawia nagłówek `Set-Cookie` z ciasteczkiem `refresh_token` (`HttpOnly`, `SameSite=Strict`, `Path=/api/auth`, `Max-Age` odpowiadające TTL `7d`, opcjonalnie `Secure` zgodnie z `AUTH_COOKIE_SECURE`) oraz zapisuje hash `refreshToken` w tabeli `RefreshToken`.

#### Scenariusz: Poprawna rejestracja nowego użytkownika
- **GIVEN** w bazie nie istnieje użytkownik o adresie `jan@example.com`
- **WHEN** klient wysyła `POST /api/auth/register` z `{ "email": "jan@example.com", "password": "BezpieczneHaslo123" }`
- **THEN** serwer odpowiada statusem HTTP `201 Created`
- **AND** w bazie powstaje rekord `User` z `email = "jan@example.com"` oraz hashem hasła różnym od tekstu jawnego
- **AND** odpowiedź JSON zawiera wyłącznie `user` (`id`, `email`, `createdAt`) oraz `accessToken`
- **AND** odpowiedź JSON nie zawiera pola `refreshToken`, `passwordHash` ani `password`
- **AND** odpowiedź zawiera nagłówek `Set-Cookie` ustawiający ciasteczko `refresh_token` z atrybutami `HttpOnly`, `SameSite=Strict`, `Path=/api/auth`, `Max-Age` (oraz `Secure`, gdy `AUTH_COOKIE_SECURE` jest włączone)
- **AND** w tabeli `RefreshToken` zapisany jest rekord powiązany z nowym użytkownikiem (wyłącznie hash tokena, bez jawnego JWT)

#### Scenariusz: Normalizacja adresu e-mail przy rejestracji
- **GIVEN** w bazie nie istnieje użytkownik o adresie `jan.kowalski@example.com`
- **WHEN** klient wysyła `POST /api/auth/register` z `{ "email": "  Jan.Kowalski@EXAMPLE.com  ", "password": "BezpieczneHaslo123" }`
- **THEN** serwer odpowiada statusem HTTP `201 Created`
- **AND** użytkownik jest zapisywany i zwracany z adresem `email = "jan.kowalski@example.com"`
- **AND** odpowiedź ustawia ciasteczko `HttpOnly` `refresh_token`

#### Scenariusz: Odrzucenie duplikatu adresu e-mail (w tym różna wielkość liter i spacje)
- **GIVEN** w bazie istnieje użytkownik o adresie `jan@example.com`
- **WHEN** klient wysyła `POST /api/auth/register` z `{ "email": "  JAN@example.com ", "password": "InneHaslo123" }`
- **THEN** serwer odpowiada statusem HTTP `409 Conflict`
- **AND** istniejący rekord `User` pozostaje niezmieniony
- **AND** nie powstaje nowy rekord `User` ani `RefreshToken`
- **AND** odpowiedź nie ustawia ciasteczka `refresh_token`

#### Scenariusz: Odrzucenie słabego lub nieprawidłowego hasła oraz błędnego e-maila
- **GIVEN** klient próbuje zarejestrować nowe konto
- **WHEN** wysyła `POST /api/auth/register` z hasłem krótszym niż `8` znaków (np. `"1234567"`), dłuższym niż `128` znaków, pustym, brakującym lub z niepoprawnym formatem `email`
- **THEN** serwer odpowiada statusem HTTP `400 Bad Request`
- **AND** żaden rekord nie zostaje zapisany w bazie danych
- **AND** odpowiedź nie ustawia ciasteczka `refresh_token`

#### Scenariusz: Bezpieczna obsługa równoległej rejestracji tego samego e-maila
- **GIVEN** dwa równoległe żądania `POST /api/auth/register` dotyczą tego samego znormalizowanego adresu `email`
- **WHEN** jedno z nich zakończy się zapisem, a drugie trafi na ograniczenie unikalności (`UNIQUE`) w bazie
- **THEN** pierwsze żądanie zwraca `201 Created` (z ciasteczkiem `refresh_token`), a drugie `409 Conflict` (zamiast `500 Internal Server Error`)

---

### REQ-AUTH-02: Bezpieczne hashowanie haseł
Hasła użytkowników muszą być hashowane przed zapisem do bazy za pomocą algorytmu **`argon2` (`argon2id`)** z indywidualną solą kryptograficzną.
- Hasło w postaci jawnej nigdy nie jest zapisywane w bazie danych.
- Dwa różne konta utworzone z identycznym hasłem otrzymują różne wartości `passwordHash`.

#### Scenariusz: Unikalna sól dla identycznych haseł
- **GIVEN** system nie posiada jeszcze kont `a@example.com` ani `b@example.com`
- **WHEN** oba konta są rejestrowane z dokładnie takim samym hasłem
- **THEN** zapisane w tabeli `User` wartości `passwordHash` obu użytkowników różnią się od siebie
- **AND** żadna z nich nie jest równa hasłu w postaci jawnej

---

### REQ-AUTH-03: Logowanie użytkownika (`POST /api/auth/login`) i ochrona przed *user enumeration*
Aplikacja `@alert-cenowy/api` udostępnia publiczny endpoint `POST /api/auth/login`.
- Adres `email` jest normalizowany (`trim` + `toLowerCase`).
- Przy poprawnym e-mailu i haśle serwer zwraca HTTP `200 OK` z JSON body `{ user, accessToken }` (gdzie `user` zawiera `id`, `email`, `createdAt`, bez `refreshToken` i `passwordHash`), ustawia nagłówek `Set-Cookie` z ciasteczkiem `refresh_token` (`HttpOnly`, `SameSite=Strict`, `Path=/api/auth`, `Max-Age` odpowiadające TTL `7d`, opcjonalnie `Secure` zgodnie z `AUTH_COOKIE_SECURE`) oraz zapisuje hash `refreshToken` w tabeli `RefreshToken`.
- Przy nieistniejącym e-mailu **lub** niepoprawnym haśle serwer zwraca identyczny status HTTP `401 Unauthorized` oraz identyczny, generyczny komunikat błędu — bez ujawniania, czy konto o podanym e-mailu istnieje (*user enumeration*).
- W zatwierdzonym modelu wielosesyjności nowe logowanie tworzy nowy rekord `RefreshToken` bez unieważniania innych aktywnych sesji użytkownika.

#### Scenariusz: Poprawne logowanie
- **GIVEN** w bazie istnieje użytkownik `jan@example.com` z ustawionym hasłem `"BezpieczneHaslo123"`
- **WHEN** klient wysyła `POST /api/auth/login` z `{ "email": "jan@example.com", "password": "BezpieczneHaslo123" }`
- **THEN** serwer odpowiada statusem HTTP `200 OK`
- **AND** odpowiedź JSON zawiera wyłącznie `user` (`id`, `email`, `createdAt`) oraz `accessToken` (bez `refreshToken` i `passwordHash`)
- **AND** odpowiedź zawiera nagłówek `Set-Cookie` ustawiający ciasteczko `refresh_token` (`HttpOnly`, `SameSite=Strict`, `Path=/api/auth`, `Max-Age`, opcjonalnie `Secure`)
- **AND** w bazie powstaje nowy aktywny rekord `RefreshToken` przypisany do tego użytkownika

#### Scenariusz: Logowanie z inną wielkością liter i białymi znakami w adresie e-mail
- **GIVEN** w bazie istnieje użytkownik `jan@example.com` z hasłem `"BezpieczneHaslo123"`
- **WHEN** klient wysyła `POST /api/auth/login` z `{ "email": "  JAN@Example.COM ", "password": "BezpieczneHaslo123" }`
- **THEN** serwer odpowiada statusem HTTP `200 OK`, zwraca `{ user, accessToken }` i ustawia ciasteczko `HttpOnly` `refresh_token`

#### Scenariusz: Błędne hasło i nieistniejący e-mail zwracają identyczny błąd (ochrona przed *user enumeration*)
- **GIVEN** w bazie istnieje użytkownik `jan@example.com`, a `nieistnieje@example.com` nie istnieje
- **WHEN** klient wysyła kolejno `POST /api/auth/login` dla `jan@example.com` z błędnym hasłem oraz dla `nieistnieje@example.com` z dowolnym hasłem
- **THEN** obie odpowiedzi mają status HTTP `401 Unauthorized`
- **AND** treść komunikatu błędu w obu przypadkach jest identyczna i generyczna (nie wskazuje, czy e-mail istnieje)
- **AND** w żadnym z przypadków nie powstaje rekord `RefreshToken` ani nie jest ustawiane ciasteczko `refresh_token`

#### Scenariusz: Nieprawidłowy format danych logowania
- **GIVEN** klient wysyła `POST /api/auth/login`
- **WHEN** w body brakuje pola `email` lub `password`, mają nieprawidłowy typ lub `email` nie ma poprawnego formatu
- **THEN** serwer odpowiada statusem HTTP `400 Bad Request`

---

### REQ-AUTH-04: Wydawanie, struktura i weryfikacja tokenów JWT (`access` i `refresh`)
System wydaje dwa rozróżnialne typy tokenów JWT:
- `accessToken` — krótkotrwały (`15m`), zwracany w JSON body i służący do autoryzacji żądań do chronionych endpointów (`Authorization: Bearer <accessToken>`), zawiera identyfikator użytkownika (`sub`), typ tokena (`access`), znaczniki `iat`/`exp` oraz unikalny identyfikator `jti` (bez wrażliwych danych).
- `refreshToken` — długotrwały (`7d`), przekazywany wyłącznie przez ciasteczko `HttpOnly` (`refresh_token`, `Path=/api/auth`, `SameSite=Strict`, konfigurowalne `Secure`), służący wyłącznie do odświeżania pary tokenów i wylogowania; zawiera `sub`, typ tokena (`refresh`), `iat`/`exp` oraz unikalny `jti`.

Zasady bezpieczeństwa:
- Tokeny są podpisywane i weryfikowane z użyciem sekretów odczytywanych wyłącznie ze zmiennych środowiskowych (osobne sekrety dla `access` i `refresh`, bez zakodowanych na stałe sekretów produkcyjnych w kodzie).
- Token `accessToken` i `refreshToken` nie są zamienne.
- Brak wymaganych sekretów JWT w konfiguracji środowiska powoduje bezpieczne przerwanie startu aplikacji (fail-fast).

#### Scenariusz: Wydanie dwóch rozróżnialnych tokenów
- **GIVEN** użytkownik pomyślnie się rejestruje lub loguje
- **WHEN** serwer generuje odpowiedź
- **THEN** `accessToken` (w JSON body) i `refreshToken` (w ciasteczku `Set-Cookie: refresh_token=...`) są różnymi tokenami JWT o poprawnych znacznikach `sub`, `iat`, `exp`, `jti` i odpowiednim typie (`access` vs `refresh`)
- **AND** czas ważności `refreshToken` (`7d`) jest dłuższy niż `accessToken` (`15m`)

#### Scenariusz: Odrzucenie tokena zmodyfikowanego lub podpisanego obcym sekretem
- **GIVEN** klient posiada token JWT ze zmodyfikowanym payloadem lub podpisany innym kluczem niż skonfigurowany w aplikacji
- **WHEN** próbuje użyć go w chronionym endpoincie lub w ciasteczku `refresh_token` w `POST /api/auth/refresh`
- **THEN** serwer odrzuca żądanie statusem HTTP `401 Unauthorized`

#### Scenariusz: Fail-fast przy braku konfiguracji sekretów JWT
- **GIVEN** w środowisku uruchomieniowym brakuje wymaganego sekretu JWT dla tokena access lub refresh
- **WHEN** aplikacja `@alert-cenowy/api` próbuje się uruchomić
- **THEN** start aplikacji kończy się błędem konfiguracyjnym (bez użycia słabego domyślnego sekretu)

---

### REQ-AUTH-05: Odświeżanie tokena i rotacja (`POST /api/auth/refresh`)
Aplikacja `@alert-cenowy/api` udostępnia publiczny endpoint `POST /api/auth/refresh`, który odczytuje `refreshToken` wyłącznie z ciasteczka `HttpOnly` o nazwie `refresh_token` (**nie wymaga JSON body**) i wykonuje **rotację**:
- Ewentualne pole `refreshToken` przesłane w JSON body nie jest wykorzystywane jako źródło tokena.
- Jeśli ciasteczko `refresh_token` jest nieobecne, puste, zbyt długie (`> 2048` znaków) lub niepoprawne, serwer odpowiada HTTP `401 Unauthorized` oraz czyści ciasteczko `refresh_token` (nagłówek `Set-Cookie` czyszczący: `HttpOnly`, `SameSite=Strict`, `Path=/api/auth`, `Max-Age=0` / wygasła data, opcjonalnie `Secure` zgodnie z `AUTH_COOKIE_SECURE`).
- Serwer weryfikuje podpis JWT, typ tokena (`refresh`), czas wygaśnięcia (`exp`), istnienie użytkownika oraz obecność odpowiadającego hasha w tabeli `RefreshToken` z `revokedAt = null`.
- Przy poprawnym tokenie serwer **atomowo** (w transakcji bazodanowej) oznacza zużyty rekord jako unieważniony w wyniku rotacji (ustawia `revokedAt` oraz powiązanie/znacznik zastąpienia `replacedById`), zapisuje nowy rekord `RefreshToken` i zwraca HTTP `200 OK` z JSON body `{ user, accessToken }` (bez `refreshToken` i `passwordHash`) oraz nowym nagłówkiem `Set-Cookie` z rotowanym ciasteczkiem `refresh_token` (`HttpOnly`, `SameSite=Strict`, `Path=/api/auth`, `Max-Age`, opcjonalnie `Secure`).
- **Wykrywanie ponownego użycia zrotowanego tokena (*reuse detection*):** jeśli klient prześle poprawnie podpisany, niewygasły `refreshToken`, którego rekord w bazie został już wcześniej unieważniony w wyniku rotacji, serwer unieważnia wszystkie pozostałe aktywne refresh tokeny tego użytkownika (wymuszając ponowne logowanie), czyści ciasteczko `refresh_token` i zwraca HTTP `401 Unauthorized`.

#### Scenariusz: Poprawne odświeżenie tokenów i rotacja
- **GIVEN** użytkownik posiada aktywny, niewygasły `refreshToken_1` zapisany w bazie jako hash z `revokedAt = null`
- **WHEN** klient wysyła `POST /api/auth/refresh` (bez wymaganego JSON body) z ciasteczkiem `Cookie: refresh_token=<refreshToken_1>`
- **THEN** serwer odpowiada statusem HTTP `200 OK`
- **AND** odpowiedź JSON zawiera wyłącznie `user` (`id`, `email`, `createdAt`) oraz nowy `accessToken_2` (bez `refreshToken` i `passwordHash`)
- **AND** odpowiedź zawiera nagłówek `Set-Cookie` ustawiający nowe ciasteczko `refresh_token=<refreshToken_2>` (`HttpOnly`, `SameSite=Strict`, `Path=/api/auth`, `Max-Age`, opcjonalnie `Secure`), gdzie `refreshToken_2 != refreshToken_1`
- **AND** rekord `refreshToken_1` w bazie ma ustawione `revokedAt` oraz oznaczenie rotacji (`replacedById`)
- **AND** w bazie istnieje nowy aktywny rekord dla hasha `refreshToken_2`

#### Scenariusz: Ponowne użycie zrotowanego refresh tokena (*reuse detection*)
- **GIVEN** `refreshToken_1` został już wcześniej użyty w `POST /api/auth/refresh` i zastąpiony przez `refreshToken_2`, a użytkownik posiada również inną aktywną sesję `refreshToken_3`
- **WHEN** klient (np. atakujący) ponownie wysyła `POST /api/auth/refresh` z ciasteczkiem `Cookie: refresh_token=<refreshToken_1>`
- **THEN** wszystkie pozostałe aktywne rekordy `RefreshToken` tego użytkownika (w tym `refreshToken_2` oraz `refreshToken_3`) zostają unieważnione (`revokedAt != null`)
- **AND** serwer odpowiada statusem HTTP `401 Unauthorized`
- **AND** odpowiedź zawiera nagłówek `Set-Cookie` czyszczący ciasteczko `refresh_token`
- **AND** późniejsza próba użycia `refreshToken_2` lub `refreshToken_3` również kończy się `401 Unauthorized` i wyczyszczeniem ciasteczka

#### Scenariusz: Odrzucenie wygasłego, nieistniejącego lub unieważnionego przez wylogowanie refresh tokena
- **GIVEN** klient posiada `refreshToken`, który wygasł, nie istnieje w bazie albo został wcześniej unieważniony przez `POST /api/auth/logout`
- **WHEN** klient wysyła `POST /api/auth/refresh` z ciasteczkiem `Cookie: refresh_token=<refreshToken>`
- **THEN** serwer odpowiada statusem HTTP `401 Unauthorized`
- **AND** odpowiedź zawiera nagłówek `Set-Cookie` czyszczący ciasteczko `refresh_token`
- **AND** nie wydaje nowych tokenów
- **AND** (w przypadku zwykłego tokena wylogowanego bez rotacji) nie unieważnia innych aktywnych sesji użytkownika

#### Scenariusz: Odrzucenie `accessToken` w ciasteczku `refresh_token`
- **GIVEN** użytkownik posiada ważny `accessToken`
- **WHEN** klient wysyła `POST /api/auth/refresh` z ciasteczkiem `Cookie: refresh_token=<accessToken>`
- **THEN** serwer odpowiada statusem HTTP `401 Unauthorized`
- **AND** odpowiedź zawiera nagłówek `Set-Cookie` czyszczący ciasteczko `refresh_token`

#### Scenariusz: Odrzucenie refresh tokena dla usuniętego użytkownika
- **GIVEN** klient posiada poprawnie podpisany `refreshToken`, lecz odpowiadający mu użytkownik został usunięty z bazy (a wraz z nim kaskadowo jego rekordy `RefreshToken`)
- **WHEN** klient wysyła `POST /api/auth/refresh` z ciasteczkiem `Cookie: refresh_token=<refreshToken>`
- **THEN** serwer odpowiada statusem HTTP `401 Unauthorized`
- **AND** odpowiedź zawiera nagłówek `Set-Cookie` czyszczący ciasteczko `refresh_token`

#### Scenariusz: Brak, puste, nieprawidłowe lub zbyt długie ciasteczko `refresh_token`
- **GIVEN** klient wysyła `POST /api/auth/refresh`
- **WHEN** brakuje ciasteczka `refresh_token`, jego wartość jest pusta, nieprawidłowo sformatowana lub przekracza `2048` znaków (nawet jeśli w JSON body przesłano `refreshToken`)
- **THEN** serwer odpowiada statusem HTTP `401 Unauthorized`
- **AND** odpowiedź zawiera nagłówek `Set-Cookie` czyszczący ciasteczko `refresh_token`

---

### REQ-AUTH-06: Wylogowanie i unieważnienie sesji (`POST /api/auth/logout`)
Aplikacja `@alert-cenowy/api` udostępnia publiczny endpoint `POST /api/auth/logout`, który odczytuje `refreshToken` bieżącej sesji wyłącznie z ciasteczka `HttpOnly` o nazwie `refresh_token` (**nie wymaga JSON body**).
- Jeśli ciasteczko zawiera token odpowiadający aktywnemu rekordowi w tabeli `RefreshToken` (`revokedAt = null`), serwer ustawia jego `revokedAt` na aktualny czas **bez ustawiania `replacedById`** (nie oznacza go jako zrotowanego).
- Operacja jest zawsze idempotentna i nie ujawnia, czy przekazany token istniał lub należał do aktywnego konta — zwraca HTTP `204 No Content` oraz czyści ciasteczko `refresh_token` (nagłówek `Set-Cookie` czyszczący: `HttpOnly`, `SameSite=Strict`, `Path=/api/auth`, `Max-Age=0` / wygasła data, opcjonalnie `Secure` zgodnie z `AUTH_COOKIE_SECURE`), nawet gdy brak ciasteczka lub token jest pusty, zbyt długi, nieznany, już wylogowany lub nieprawidłowo podpisany.
- Wylogowanie unieważnia wyłącznie przekazaną sesję i nie wpływa na inne aktywne sesje tego samego użytkownika.

#### Scenariusz: Poprawne wylogowanie aktywnej sesji
- **GIVEN** użytkownik ma dwie aktywne sesje: `refreshToken_A` (laptop) i `refreshToken_B` (telefon)
- **WHEN** klient wysyła `POST /api/auth/logout` (bez wymaganego JSON body) z ciasteczkiem `Cookie: refresh_token=<refreshToken_A>`
- **THEN** serwer odpowiada statusem HTTP `204 No Content`
- **AND** odpowiedź zawiera nagłówek `Set-Cookie` czyszczący ciasteczko `refresh_token`
- **AND** rekord `refreshToken_A` ma ustawione `revokedAt` (oraz `replacedById = null`) i jego dalsze użycie w `POST /api/auth/refresh` zwraca `401 Unauthorized`
- **AND** sesja `refreshToken_B` pozostaje aktywna (`revokedAt = null`) i nadal pozwala odświeżyć tokeny

#### Scenariusz: Powtórne wylogowanie tym samym tokenem (idempotentność)
- **GIVEN** `refreshToken_A` został już wcześniej unieważniony przez `POST /api/auth/logout`
- **WHEN** klient ponownie wysyła `POST /api/auth/logout` z ciasteczkiem `Cookie: refresh_token=<refreshToken_A>`
- **THEN** serwer odpowiada statusem HTTP `204 No Content`
- **AND** odpowiedź zawiera nagłówek `Set-Cookie` czyszczący ciasteczko `refresh_token`
- **AND** nie modyfikuje istniejących wartości `revokedAt` ani nie unieważnia innych sesji użytkownika

#### Scenariusz: Wylogowanie bez ciasteczka lub z nieprawidłowym/nieznanym tokenem
- **GIVEN** klient wysyła `POST /api/auth/logout`
- **WHEN** brakuje ciasteczka `refresh_token` **lub** zawiera ono pustą wartość, zbyt długi ciąg znaków, token nieznany w bazie lub token nieprawidłowo podpisany
- **THEN** serwer odpowiada statusem HTTP `204 No Content` (nie ujawnia stanu sesji ani istnienia konta)
- **AND** odpowiedź zawiera nagłówek `Set-Cookie` czyszczący ciasteczko `refresh_token`

---

### REQ-AUTH-07: `AuthGuard`, dekorator `@CurrentUser()` i chroniony endpoint `GET /api/auth/me`
Aplikacja udostępnia reużywalne komponenty autoryzacyjne (przygotowane również pod Etap 5):
- `AuthGuard` odczytuje nagłówek `Authorization` w formacie `Bearer <accessToken>`, weryfikuje podpis JWT, typ tokena (`access`), ważność czasową (`exp`) oraz sprawdza istnienie użytkownika o ID `sub` w bazie danych.
- Po pozytywnej weryfikacji `AuthGuard` udostępnia w kontekście żądania bezpieczny obiekt użytkownika (`id`, `email`, `createdAt` — **bez `passwordHash`**).
- Własny dekorator parametru `@CurrentUser()` pozwala kontrolerom odczytać zweryfikowanego użytkownika z żądania.
- Endpoint `GET /api/auth/me` jest chroniony przez `AuthGuard`, pobiera dane wyłącznie za pomocą `@CurrentUser()` i zwraca HTTP `200 OK` z `{ id, email, createdAt }`.

#### Scenariusz: Poprawny dostęp do `GET /api/auth/me`
- **GIVEN** użytkownik `jan@example.com` posiada ważny `accessToken`
- **WHEN** klient wysyła `GET /api/auth/me` z nagłówkiem `Authorization: Bearer <accessToken>`
- **THEN** serwer odpowiada statusem HTTP `200 OK`
- **AND** ciało odpowiedzi zawiera wyłącznie bezpieczne dane zalogowanego użytkownika (`id`, `email`, `createdAt`)
- **AND** odpowiedź nie zawiera `passwordHash` ani innych wrażliwych pól

#### Scenariusz: Izolacja danych pomiędzy użytkownikami
- **GIVEN** istnieją dwaj zalogowani użytkownicy: Użytkownik A (`accessToken_A`) i Użytkownik B (`accessToken_B`)
- **WHEN** wysyłane są żądania `GET /api/auth/me` z `accessToken_A` oraz `accessToken_B`
- **THEN** odpowiedź dla `accessToken_A` zawiera wyłącznie dane Użytkownika A, a dla `accessToken_B` wyłącznie dane Użytkownika B

#### Scenariusz: Brak nagłówka `Authorization` lub niepoprawny format
- **GIVEN** klient wywołuje `GET /api/auth/me`
- **WHEN** brakuje nagłówka `Authorization`, schemat nie jest `Bearer`, brakuje tokena po `Bearer ` lub format nagłówka jest nieprawidłowy
- **THEN** serwer odpowiada statusem HTTP `401 Unauthorized`

#### Scenariusz: Wygasły `accessToken` lub błędny typ tokena (`refreshToken`)
- **GIVEN** klient wysyła `GET /api/auth/me` z wygasłym `accessToken` **lub** z ważnym `refreshToken` w nagłówku `Authorization: Bearer ...`
- **WHEN** `AuthGuard` weryfikuje żądanie
- **THEN** serwer odpowiada statusem HTTP `401 Unauthorized`

#### Scenariusz: Ważny `accessToken` dla usuniętego użytkownika
- **GIVEN** klient posiada poprawnie podpisany, niewygasły `accessToken` użytkownika, który został następnie usunięty z bazy danych
- **WHEN** klient wysyła `GET /api/auth/me` z tym tokenem
- **THEN** serwer odpowiada statusem HTTP `401 Unauthorized`

---

### REQ-AUTH-08: Poufność danych, brak wycieku sekretów, CORS i higiena logów
Konfiguracja, odpowiedzi HTTP, nagłówki CORS i logi modułu `auth` muszą spełniać wymogi bezpieczeństwa repozytorium:
- Żadna odpowiedź HTTP (sukces ani błąd) nie może zwracać `passwordHash`, `password`, `refreshToken` w JSON body, hashów refresh tokenów, sekretów JWT, surowych błędów bazy ani stack trace'ów.
- Logi aplikacyjne nie mogą zapisywać haseł w postaci jawnej, surowych wartości `accessToken` / `refreshToken`, nagłówków `Authorization`, **`Cookie`** i **`Set-Cookie`** ani sekretów JWT.
- Wymagane zmienne środowiskowe dla JWT, **`AUTH_COOKIE_SECURE`** oraz **`CORS_ORIGIN`** są udokumentowane w `.env.example` wyłącznie nieprodukcyjnymi placeholderami, a `.env` pozostaje ignorowany przez `.gitignore`.
- Konfiguracja CORS musi używać **`credentials: true`** oraz jawnie dozwolonego origina odczytanego z `CORS_ORIGIN` — **niedozwolone jest użycie wildcarda `origin: '*'`** przy `credentials: true`.

#### Scenariusz: Brak wrażliwych danych w odpowiedziach błędów i sukcesów
- **GIVEN** klient wywołuje dowolny endpoint `/api/auth/*` (zarówno ze skutkiem pozytywnym, jak i błędem `400`/`401`/`409`)
- **WHEN** sprawdzana jest treść odpowiedzi JSON
- **THEN** nie zawiera ona pola `passwordHash`, przesłanego hasła, `refreshToken`, hasha refresh tokena, sekretu JWT ani śladu stosu (stack trace)

#### Scenariusz: Brak wrażliwych nagłówków i tokenów w logach
- **GIVEN** klient wywołuje dowolny endpoint `/api/auth/*` z nagłówkami `Authorization`, `Cookie` lub otrzymuje nagłówek `Set-Cookie`
- **WHEN** sprawdzane są logi aplikacji
- **THEN** logi nie zawierają haseł w postaci jawnej, wartości `accessToken` / `refreshToken`, nagłówków `Authorization`, `Cookie`, `Set-Cookie` ani sekretów JWT

#### Scenariusz: Dokumentacja zmiennych JWT, `AUTH_COOKIE_SECURE` i `CORS_ORIGIN` w `.env.example`
- **GIVEN** repozytorium zawiera zmiany z etapu autentykacji
- **WHEN** sprawdzane są pliki `.env.example` i `.gitignore`
- **THEN** `.env.example` dokumentuje zmienne konfiguracyjne JWT, `AUTH_COOKIE_SECURE` oraz `CORS_ORIGIN` za pomocą nieprodukcyjnych placeholderów
- **AND** plik `.env` pozostaje objęty regułą ignorowania w `.gitignore`

#### Scenariusz: Konfiguracja CORS z `credentials: true` i jawnie dozwolonym originem
- **GIVEN** aplikacja `@alert-cenowy/api` jest skonfigurowana z jawną wartością `CORS_ORIGIN` (np. `http://localhost:5173`)
- **WHEN** klient wysyła żądanie CORS (np. preflight `OPTIONS` lub `POST /api/auth/refresh`) z dozwolonego origina
- **THEN** odpowiedź zawiera `Access-Control-Allow-Credentials: true` oraz dokładny dozwolony origin (nigdy `*`)
- **AND** żądania z niedozwolonego origina nie otrzymują zezwalającego nagłówka `Access-Control-Allow-Origin`

---

### REQ-AUTH-09: Brak regresji publicznych endpointów `health`
Dodanie modułu `auth` i `AuthGuard` nie może chronić ani zmieniać kontraktu istniejących endpointów technicznych.

#### Scenariusz: Publiczna dostępność `/api/health` i `/api/health/ready`
- **GIVEN** aplikacja `@alert-cenowy/api` jest uruchomiona z aktywnym modułem `auth`
- **WHEN** klient wysyła `GET /api/health` oraz `GET /api/health/ready` bez nagłówka `Authorization`
- **THEN** oba endpointy odpowiadają zgodnie z bazową specyfikacją `health` (nie zwracają `401 Unauthorized`)

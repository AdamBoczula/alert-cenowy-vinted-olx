# Web — Specyfikacja bazowa

## Domena

Oddzielna aplikacja frontendowa SPA (`apps/web/`, `@alert-cenowy/web`) komunikująca się z backendem `@alert-cenowy/api` przez REST API (proxy `/api`) i współdzieląca kontrakty z `@alert-cenowy/shared`.

## Wymagania

### REQ-WEB-01: Inicjalizacja aplikacji `@alert-cenowy/web` i współdzielenie kontraktów

W monorepo powstaje oddzielna aplikacja frontendowa `apps/web/` (nazwa pakietu `@alert-cenowy/web`), zbudowana w oparciu o React 19, Vite, TypeScript (`strict: true`, dziedziczący z `tsconfig.base.json`) oraz Tailwind CSS v4 (`@tailwindcss/vite`).

- Aplikacja współdzieli kontrakty danych i stałe walidacyjne bezpośrednio z `@alert-cenowy/shared` (m.in. `AuthUser`, `AuthResponse`, `LoginRequest`, `RegisterRequest`, `HealthResponse`, `ReadinessResponse`, `AUTH_PASSWORD_MIN_LENGTH`, `AUTH_PASSWORD_MAX_LENGTH`, `AUTH_EMAIL_MAX_LENGTH`), bez duplikowania ich definicji w kodzie frontendu.
- Aplikacja jest skonfigurowana jako SPA (React Router v8) z `QueryClientProvider` (`@tanstack/react-query`), formularzami `@tanstack/react-form` (wydzielone hooki `useLoginForm.ts` i `useRegisterForm.ts` łączące `useForm` z `useMutation`), typowanymi tłumaczeniami `i18next` + `react-i18next` (`src/i18n/locales/pl.json` + `src/i18n/i18next.d.ts`) oraz warstwą autoryzacji (`AuthProvider.tsx` + `authContext.ts` + `useAuth.ts`).

#### Scenariusz: Budowanie aplikacji z użyciem kontraktów `@alert-cenowy/shared`

- **GIVEN** pakiet `@alert-cenowy/shared` udostępnia typy i stałe dla domen `auth` oraz `health`
- **WHEN** uruchamiane jest budowanie aplikacji `@alert-cenowy/web` (`build`)
- **THEN** kompilacja TypeScript w trybie `strict` oraz bundling Vite kończą się sukcesem bez błędów typowania i bez zduplikowanych stałych walidacyjnych

#### Scenariusz: Spójność limitów walidacji z backendem

- **GIVEN** stałe `AUTH_PASSWORD_MIN_LENGTH`, `AUTH_PASSWORD_MAX_LENGTH` i `AUTH_EMAIL_MAX_LENGTH` są zdefiniowane w `@alert-cenowy/shared`
- **WHEN** użytkownik wprowadza dane w formularzach `/login` lub `/register`
- **THEN** walidacja po stronie klienta opiera się wyłącznie na tych stałych (zgodnych z DTO w `@alert-cenowy/api`)

---

### REQ-WEB-02: Przechowywanie sesji w pamięci RAM i cichy bootstrap sesji

Aplikacja przechowuje stan bieżącej sesji (`user` oraz `accessToken`) **wyłącznie w pamięci RAM** wewnątrz `AuthContext`.

- Zabrania się zapisywania `accessToken`, `refreshToken` lub obiektu `user` w `localStorage`, `sessionStorage` albo w ciasteczkach dostępnych dla JavaScriptu.
- Przy pierwszym uruchomieniu aplikacji (oraz po pełnym odświeżeniu karty przeglądarki) `AuthContext` rozpoczyna pracę w stanie ładowania (`initializing`) i wykonuje dokładnie jedną cichą próbę odtworzenia sesji przez `POST /api/auth/refresh` (z `credentials: 'include'`, bez JSON body).
- Jeśli odtworzenie sesji się powiedzie (`200 OK`), aplikacja zapisuje `user` i `accessToken` w pamięci RAM i przechodzi do stanu zalogowanego (`authenticated`).
- Jeśli odtworzenie sesji zwróci `401 Unauthorized`, aplikacja czyści stan sesji w pamięci, przechodzi do stanu niezalogowanego (`unauthenticated`) i **nie wyświetla** użytkownikowi komunikatu błędu (brak ciasteczka jest normalnym stanem gościa).
- Jeśli podczas bootstrapu wystąpi błąd sieciowy lub błąd serwera (`5xx`), aplikacja nie wpada w pętlę ponowień, kończy stan ładowania jako niezalogowany (z opcjonalnym dyskretnym komunikatem o niedostępności API) i umożliwia późniejszą próbę logowania.

#### Scenariusz: Odtworzenie sesji po odświeżeniu strony przez ciasteczko `HttpOnly`

- **GIVEN** użytkownik jest zalogowany i przeglądarka posiada aktywne ciasteczko `HttpOnly` `refresh_token`
- **WHEN** użytkownik odświeża stronę (np. `/`)
- **THEN** aplikacja przez chwilę wyświetla stan ładowania sesji (bez migania ekranu `/login`)
- **AND** wysyła dokładnie jedno żądanie `POST /api/auth/refresh` z `credentials: 'include'` (bez JSON body)
- **AND** po otrzymaniu `200 OK` zapisuje `user` i nowy `accessToken` wyłącznie w pamięci RAM i wyświetla chroniony Dashboard `/`
- **AND** `localStorage` oraz `sessionStorage` nie zawierają tokenów ani danych sesji

#### Scenariusz: Start aplikacji bez aktywnej sesji (gość)

- **GIVEN** przeglądarka nie posiada ważnego ciasteczka `refresh_token`
- **WHEN** użytkownik otwiera `/`
- **THEN** aplikacja wysyła próbę `POST /api/auth/refresh`, która zwraca `401 Unauthorized`
- **AND** aplikacja przechodzi do stanu niezalogowanego i przekierowuje użytkownika na `/login`
- **AND** na ekranie `/login` nie pojawia się żaden alarmujący komunikat błędu dotyczący wygasłej sesji

#### Scenariusz: Brak tokenów w pamięci trwałej przeglądarki

- **GIVEN** użytkownik pomyślnie zarejestrował się, zalogował lub odświeżył sesję
- **WHEN** sprawdzana jest zawartość `window.localStorage`, `window.sessionStorage` oraz `document.cookie`
- **THEN** żaden z tych magazynów nie zawiera `accessToken`, `refreshToken` ani obiektu `user`

#### Scenariusz: Błąd sieciowy lub `5xx` podczas bootstrapu sesji

- **GIVEN** serwer API jest niedostępny lub zwraca `500 Internal Server Error` na `POST /api/auth/refresh`
- **WHEN** aplikacja uruchamia się na dowolnej trasie
- **THEN** aplikacja nie zawiesza się na ekranie ładowania i nie ponawia żądania w nieskończonej pętli
- **AND** kończy bootstrap jako niezalogowana i przekierowuje chronione trasy na `/login`

---

### REQ-WEB-03: Klient HTTP (`apiClient`), typowane błędy i mechanizm _single-flight refresh_

Aplikacja wykorzystuje dedykowany lekki wrapper na natywny `fetch` (`apiClient`) do całej komunikacji z REST API:

- Każde żądanie ustawia `credentials: 'include'`, aby przeglądarka automatycznie przesyłała i odbierała ciasteczko `HttpOnly` `refresh_token`.
- Dla żądań chronionych (gdy `accessToken` jest obecny w pamięci) `apiClient` dołącza nagłówek `Authorization: Bearer <accessToken>`.
- Odpowiedzi błędów NestJS w formacie `{ statusCode, message, error }` (gdzie `message` może być ciągiem znaków `string` lub tablicą `string[]`) są parsowane do typowanego obiektu błędu aplikacji (z bezpiecznym fallbackiem dla odpowiedzi niebędących JSON-em oraz błędów sieciowych).
- **Single-flight refresh przy `401`:**
  - Jeśli żądanie do chronionego endpointu zwróci `401 Unauthorized`, `apiClient` uruchamia `POST /api/auth/refresh`.
  - Gdy kilka żądań równocześnie otrzyma `401 Unauthorized`, wysyłane jest **dokładnie jedno** współdzielone żądanie `POST /api/auth/refresh` (zapobiega to równoległemu użyciu zrotowanego tokena i uruchomieniu backendowego _reuse detection_).
  - Po pomyślnym odświeżeniu `accessToken` (i `user`) w `AuthContext` zostają zaktualizowane, a każde oczekujące żądanie zostaje ponowione **dokładnie raz** z nowym nagłówkiem `Authorization: Bearer <newAccessToken>`.
  - Jeśli ponowione żądanie ponownie zwróci `401 Unauthorized`, `apiClient` **nie uruchamia** kolejnego odświeżania.
  - Jeśli `POST /api/auth/refresh` zwróci `401` lub błąd sieci/serwera, `apiClient` przekazuje błąd, a `AuthContext` czyści stan sesji oraz prywatny cache TanStack Query i przekierowuje użytkownika na `/login`.
  - Endpointy autentykacji: `/auth/login`, `/auth/register`, `/auth/refresh` oraz `/auth/logout` są **wyłączone** z automatycznego _single-flight refresh_, aby uniknąć pętli odświeżania.

#### Scenariusz: Równoległe błędy `401` wyzwalają dokładnie jedno `POST /api/auth/refresh`

- **GIVEN** użytkownik ma w pamięci wygasły `accessToken`, ale ważne ciasteczko `HttpOnly` `refresh_token`
- **WHEN** dwa lub więcej chronionych żądań (np. równoległe wywołania `GET /api/auth/me` i przyszłych zasobów) jednocześnie otrzymują odpowiedź `401 Unauthorized`
- **THEN** `apiClient` wysyła **dokładnie jedno** żądanie `POST /api/auth/refresh`
- **AND** po otrzymaniu nowego `accessToken` aktualizuje stan sesji w pamięci RAM
- **AND** każde z oryginalnych żądań zostaje ponowione dokładnie raz z nowym nagłówkiem `Authorization: Bearer <newAccessToken>` i kończy się sukcesem

#### Scenariusz: Brak pętli odświeżania dla `/auth/login`, `/auth/register`, `/auth/refresh`, `/auth/logout`

- **GIVEN** serwer odpowiada `401 Unauthorized` na żądanie `POST /api/auth/login` lub `POST /api/auth/refresh`
- **WHEN** `apiClient` obsługuje odpowiedź błędu
- **THEN** nie zostaje wysłane żadne dodatkowe żądanie `POST /api/auth/refresh`
- **AND** typowany błąd ze statusem `401` i komunikatem z API zostaje zwrócony bezpośrednio do wywołującego

#### Scenariusz: Ponowione żądanie nadal zwraca `401`

- **GIVEN** pierwsze żądanie chronione otrzymało `401`, a `POST /api/auth/refresh` zakończyło się sukcesem i wydało nowy `accessToken`
- **WHEN** jednokrotne ponowienie oryginalnego żądania z nowym tokenem ponownie zwraca `401 Unauthorized`
- **THEN** `apiClient` nie wysyła drugiego żądania `POST /api/auth/refresh`
- **AND** błąd `401` zostaje zwrócony bez nieskończonej pętli

#### Scenariusz: Nieudane odświeżenie sesji podczas pracy użytkownika

- **GIVEN** `accessToken` wygasł, a ciasteczko `refresh_token` zostało unieważnione lub wygasło po stronie serwera
- **WHEN** chronione żądanie otrzymuje `401`, a kolejne `POST /api/auth/refresh` również zwraca `401`
- **THEN** sesja w pamięci RAM oraz prywatny cache TanStack Query zostają wyczyszczone
- **AND** użytkownik zostaje przekierowany na `/login`

#### Scenariusz: Parsowanie błędów walidacji NestJS (`string[]`) oraz pojedynczych błędów (`string`)

- **GIVEN** serwer zwraca JSON `{ "statusCode": 400, "message": ["email must be an email", "password must be longer than or equal to 8 characters"], "error": "Bad Request" }` lub `{ "statusCode": 409, "message": "Email is already registered", "error": "Conflict" }`
- **WHEN** `apiClient` przetwarza odpowiedź
- **THEN** udostępnia wywołującemu ustrukturyzowany obiekt błędu zawierający `statusCode`, listę lub treść `message` oraz opcjonalny `error`

---

### REQ-WEB-04: Ochrona tras i routing SPA (`ProtectedRoute`, `GuestOnlyRoute`, `*`)

Aplikacja wykorzystuje React Router v8 (tryb SPA) z następującą polityką dostępu:

- `ProtectedRoute` chroni trasę `/` (Dashboard):
  - podczas bootstrapu sesji (`initializing`) wyświetla ekran ładowania (nie przekierowuje przedwcześnie na `/login`),
  - dla niezalogowanego użytkownika przekierowuje na `/login`,
  - dla zalogowanego użytkownika renderuje zawartość trasy.
- `GuestOnlyRoute` otacza trasy `/login` oraz `/register`:
  - podczas bootstrapu sesji (`initializing`) wyświetla ekran ładowania (nie pokazuje formularza zalogowanym użytkownikom),
  - dla zalogowanego użytkownika przekierowuje na `/`,
  - dla niezalogowanego użytkownika renderuje formularz.
- Trasa fallback (`*`) obsługuje nieznane adresy URL w ramach SPA (wyświetla czytelną stronę 404 w języku polskim z linkiem powrotnym na `/` lub `/login` — w zależności od stanu zalogowania; wariant przekierowania wymaga potwierdzenia w otwartych pytaniach).

#### Scenariusz: Przekierowanie gościa z chronionej trasy `/` na `/login`

- **GIVEN** użytkownik nie jest zalogowany i bootstrap sesji zakończył się stanem `unauthenticated`
- **WHEN** użytkownik przechodzi bezpośrednio pod adres `/`
- **THEN** zostaje przekierowany na `/login`
- **AND** zawartość chronionego Dashboardu nie jest renderowana

#### Scenariusz: Przekierowanie zalogowanego użytkownika z `/login` i `/register` na `/`

- **GIVEN** użytkownik jest zalogowany (`authenticated`)
- **WHEN** próbuje otworzyć adres `/login` lub `/register`
- **THEN** zostaje przekierowany na `/` (Dashboard)

#### Scenariusz: Ekran ładowania podczas bootstrapu sesji

- **GIVEN** żądanie `POST /api/auth/refresh` przy starcie aplikacji jest jeszcze w toku
- **WHEN** użytkownik otwiera `/`, `/login` lub `/register`
- **THEN** widoczny jest dostępny komunikacyjny stan ładowania (np. `role="status"`, tekst po polsku)
- **AND** nie następuje przedwczesne przekierowanie ani miganie docelowego ekranu

#### Scenariusz: Obsługa nieznanej trasy (`*`)

- **GIVEN** użytkownik wpisuje nieistniejący adres URL w aplikacji (np. `/nie-istnieje`)
- **WHEN** router dopasowuje trasę fallback `*`
- **THEN** użytkownik widzi czytelny ekran błędu 404 po polsku (bez białego ekranu i bez błędu JS) z działającym linkiem powrotnym do strony głównej (`/`) lub logowania (`/login`)

---

### REQ-WEB-05: Rejestracja użytkownika (`/register`)

Trasa `/register` udostępnia formularz tworzenia nowego konta po polsku:

- Pola formularza: adres e-mail, hasło oraz potwierdzenie hasła.
- Walidacja po stronie klienta jest zgodna ze stałymi z `@alert-cenowy/shared` i kontraktem `RegisterDto`:
  - `email`: wymagany, poprawny format adresu e-mail, długość po `trim()` nie większa niż `AUTH_EMAIL_MAX_LENGTH` (`254`); wartość jest normalizowana (`trim().toLowerCase()`) przy wysyłce,
  - `password`: wymagane, długość od `AUTH_PASSWORD_MIN_LENGTH` (`8`) do `AUTH_PASSWORD_MAX_LENGTH` (`128`) znaków; hasło **nie jest** automatycznie przycinane (`trim`),
  - potwierdzenie hasła: musi być identyczne z polem hasła.
- Podczas wysyłki żądania `POST /api/auth/register` wysyłany jest wyłącznie kontrakt `RegisterRequest` (`{ email, password }` — **bez** pola potwierdzenia hasła, aby spełnić rygorystyczną walidację backendu), a przycisk wysłania jest zablokowany (ochrona przed podwójnym wysłaniem).
- Po sukcesie (`201 Created`): aplikacja zapisuje `user` i `accessToken` w `AuthContext` (RAM) i przekierowuje na `/` (Dashboard).
- Błędy:
  - `400 Bad Request`: prezentuje czytelne komunikaty walidacji po polsku powiązane z formularzem (`role="alert"`),
  - `409 Conflict`: prezentuje czytelny komunikat po polsku informujący, że konto z podanym adresem e-mail już istnieje,
  - błąd sieciowy / `5xx`: prezentuje bezpieczny, ogólny komunikat błędu po polsku (bez szczegółów technicznych).
- Formularz zawiera link nawigacyjny do `/login`.

#### Scenariusz: Poprawna rejestracja i automatyczne zalogowanie

- **GIVEN** niezalogowany użytkownik znajduje się na `/register`
- **WHEN** wpisuje poprawny adres e-mail (np. `  Nowy.Uzytkownik@Example.com  `), hasło o długości 8–128 znaków, identyczne potwierdzenie hasła i wysyła formularz
- **THEN** aplikacja wysyła `POST /api/auth/register` z `{ email: "nowy.uzytkownik@example.com", password: "<hasło>" }` (bez pola potwierdzenia hasła) i `credentials: 'include'`
- **AND** po otrzymaniu `201 Created` zapisuje sesję w pamięci RAM i przekierowuje użytkownika na `/` (Dashboard)

#### Scenariusz: Błąd walidacji po stronie klienta (zbyt krótkie/długie hasło, różne hasła, zły e-mail)

- **GIVEN** niezalogowany użytkownik znajduje się na `/register`
- **WHEN** próbuje wysłać formularz z niepoprawnym e-mailem, hasłem krótszym niż `8` lub dłuższym niż `128` znaków albo niezgodnym potwierdzeniem hasła
- **THEN** żądanie HTTP do API nie zostaje wysłane
- **AND** pod odpowiednimi polami lub w komunikacie `role="alert"` pojawiają się czytelne komunikaty walidacyjne po polsku

#### Scenariusz: Błąd `409 Conflict` przy zajętym adresie e-mail

- **GIVEN** w systemie istnieje już konto `jan@example.com`
- **WHEN** użytkownik wysyła formularz rejestracji z adresem `jan@example.com`
- **THEN** serwer odpowiada `409 Conflict`
- **AND** użytkownik pozostaje na `/register` i widzi czytelny komunikat `role="alert"` po polsku, że konto z tym adresem e-mail już istnieje

#### Scenariusz: Błąd `400 Bad Request` zwrócony przez API

- **GIVEN** serwer odrzuca dane rejestracji statusem `400 Bad Request` (np. tablica błędów w `message`)
- **WHEN** `apiClient` odbierze odpowiedź
- **THEN** formularz wyświetla czytelny komunikat błędu po polsku w elemencie `role="alert"` i ponownie odblokowuje przycisk wysłania

#### Scenariusz: Błąd sieciowy lub `5xx` podczas rejestracji

- **GIVEN** API jest niedostępne lub zwraca `500 Internal Server Error`
- **WHEN** użytkownik wysyła poprawny formularz na `/register`
- **THEN** widzi ogólny, zrozumiały komunikat błędu po polsku (bez stack trace'ów i szczegółów serwera)
- **AND** przycisk wysłania zostaje ponownie odblokowany

#### Scenariusz: Nawigacja z `/register` do `/login`

- **GIVEN** użytkownik znajduje się na `/register`
- **WHEN** klika link „Zaloguj się”
- **THEN** następuje przejście do trasy `/login`

---

### REQ-WEB-06: Logowanie użytkownika (`/login`)

Trasa `/login` udostępnia formularz logowania po polsku:

- Pola formularza: adres e-mail oraz hasło.
- Walidacja po stronie klienta jest zgodna ze stałymi z `@alert-cenowy/shared` i kontraktem `LoginDto`:
  - `email`: wymagany, poprawny format adresu e-mail, długość po `trim()` nie większa niż `AUTH_EMAIL_MAX_LENGTH` (`254`); normalizacja (`trim().toLowerCase()`) przy wysyłce,
  - `password`: wymagane (niepuste), maksymalnie `AUTH_PASSWORD_MAX_LENGTH` (`128`) znaków — **bez** wymuszania minimum `8` znaków na ekranie logowania (zgodnie z `LoginDto`); hasło **nie jest** automatycznie przycinane (`trim`).
- Podczas wysyłki `POST /api/auth/login` przycisk wysłania jest zablokowany (ochrona przed podwójnym wysłaniem).
- Po sukcesie (`200 OK`): aplikacja zapisuje `user` i `accessToken` w `AuthContext` (RAM) i przekierowuje na `/` (Dashboard).
- Błędy:
  - `401 Unauthorized`: wyświetla generyczny komunikat po polsku (np. „Nieprawidłowy adres e-mail lub hasło.”) — bez ujawniania, czy konto o podanym e-mailu istnieje (_user enumeration_),
  - `400 Bad Request`: wyświetla czytelne komunikaty walidacji po polsku (`role="alert"`),
  - błąd sieciowy / `5xx`: wyświetla ogólny komunikat błędu po polsku.
- Formularz zawiera link nawigacyjny do `/register`.

#### Scenariusz: Poprawne logowanie i przejście do Dashboardu

- **GIVEN** w systemie istnieje konto `jan@example.com` z poprawnym hasłem
- **WHEN** niezalogowany użytkownik na `/login` wprowadza `  JAN@example.com  ` oraz poprawne hasło i wysyła formularz
- **THEN** aplikacja wysyła `POST /api/auth/login` z `{ email: "jan@example.com", password: "<hasło>" }` i `credentials: 'include'`
- **AND** po otrzymaniu `200 OK` zapisuje `user` i `accessToken` wyłącznie w pamięci RAM i przekierowuje użytkownika na `/`

#### Scenariusz: Błędne dane logowania (`401 Unauthorized`) — ochrona przed _user enumeration_

- **GIVEN** użytkownik znajduje się na `/login`
- **WHEN** wpisuje błędne hasło dla istniejącego konta **lub** adres e-mail nieistniejącego konta
- **THEN** serwer odpowiada `401 Unauthorized`
- **AND** aplikacja w obu przypadkach wyświetla identyczny, generyczny komunikat błędu po polsku (np. „Nieprawidłowy adres e-mail lub hasło.”) z `role="alert"`
- **AND** nie uruchamia automatycznego `POST /api/auth/refresh`

#### Scenariusz: Walidacja po stronie klienta i błąd `400 Bad Request`

- **GIVEN** użytkownik znajduje się na `/login`
- **WHEN** wysyła pusty formularz, niepoprawny format adresu e-mail lub hasło dłuższe niż `128` znaków
- **THEN** walidacja blokuje wysłanie i wyświetla czytelne komunikaty po polsku
- **AND** jeśli API mimo to zwróci `400 Bad Request`, formularz prezentuje komunikat błędu w `role="alert"`

#### Scenariusz: Akceptacja krótkiego niepustego hasła w walidacji logowania

- **GIVEN** użytkownik znajduje się na `/login`
- **WHEN** wpisuje poprawny adres e-mail i niepuste hasło krótsze niż `8` znaków
- **THEN** formularz pozwala wysłać żądanie `POST /api/auth/login` (zgodnie z kontraktem `LoginDto`), a wynik autoryzacji rozstrzyga backend

#### Scenariusz: Blokada podwójnego wysłania formularza i nawigacja do `/register`

- **GIVEN** użytkownik znajduje się na `/login`
- **WHEN** wysyła poprawny formularz podczas trwającego żądania HTTP
- **THEN** przycisk wysłania jest nieaktywny do czasu otrzymania odpowiedzi
- **AND** kliknięcie linku „Utwórz konto” / „Zarejestruj się” przed wysłaniem przenosi użytkownika na `/register`

---

### REQ-WEB-07: Wylogowanie użytkownika (`POST /api/auth/logout`)

Na chronionym Dashboardzie (`/`) dostępny jest wyraźnie oznaczony przycisk wylogowania („Wyloguj”).

- Kliknięcie wywołuje `POST /api/auth/logout` z `credentials: 'include'` (bez JSON body).
- Niezależnie od wyniku żądania (również gdy serwer zwróci błąd lub wystąpi problem sieciowy), aplikacja czyści `user` i `accessToken` w `AuthContext` (RAM), usuwa prywatne dane z cache `@tanstack/react-query` i przekierowuje użytkownika na `/login` (_fail-safe logout_).
- Podczas trwającej operacji wylogowania przycisk jest tymczasowo zablokowany, aby zapobiec wielokrotnym kliknięciom.

#### Scenariusz: Poprawne wylogowanie użytkownika

- **GIVEN** zalogowany użytkownik znajduje się na `/`
- **WHEN** klika przycisk „Wyloguj”
- **THEN** aplikacja wysyła `POST /api/auth/logout` z `credentials: 'include'`
- **AND** czyści stan sesji w pamięci RAM oraz prywatny cache TanStack Query (w tym wynik `GET /api/auth/me`)
- **AND** przekierowuje użytkownika na `/login`
- **AND** ponowne odświeżenie strony lub wejście na `/` po wylogowaniu pozostawia użytkownika na `/login`

#### Scenariusz: Wylogowanie mimo błędu sieciowego (fail-safe)

- **GIVEN** zalogowany użytkownik znajduje się na `/`, ale żądanie `POST /api/auth/logout` kończy się błędem sieciowym lub statusem `5xx`
- **WHEN** użytkownik klika przycisk „Wyloguj”
- **THEN** aplikacja i tak czyści `AuthContext` oraz prywatny cache TanStack Query i przekierowuje na `/login`, aby nie uwięzić użytkownika w pozornie aktywnej sesji

---

### REQ-WEB-08: Dashboard chroniony (`/`) i profil użytkownika (`GET /api/auth/me`)

Po zalogowaniu trasa `/` wyświetla czytelny, responsywny Dashboard z danymi bieżącego użytkownika pobieranymi przez `@tanstack/react-query` z chronionego endpointu `GET /api/auth/me`:

- Prezentuje bezpieczne pola z kontraktu `AuthUser`: adres `email` oraz sformatowaną datę utworzenia konta `createdAt` (opcjonalnie identyfikator konta `id`).
- Nie wyświetla `accessToken`, `passwordHash` ani żadnych innych wrażliwych informacji.
- Obsługuje stany ładowania danych profilu oraz błędu (z przyciskiem ponowienia próby), a przy nieodwracalnym `401` (po nieudanej próbie _single-flight refresh_) czyści sesję i kieruje na `/login`.

#### Scenariusz: Wyświetlenie danych zalogowanego użytkownika na `/`

- **GIVEN** użytkownik `jan@example.com` jest zalogowany
- **WHEN** otwiera Dashboard `/`
- **THEN** aplikacja pobiera profil przez `GET /api/auth/me` z nagłówkiem `Authorization: Bearer <accessToken>`
- **AND** wyświetla adres `jan@example.com` oraz datę utworzenia konta w czytelnym formacie
- **AND** w DOM nie ma wyświetlonego `accessToken` ani żadnego `passwordHash`

#### Scenariusz: Odświeżenie wygasłego tokena w tle przy ładowaniu `GET /api/auth/me`

- **GIVEN** użytkownik otwiera Dashboard z wygasłym `accessToken` w pamięci, ale ważnym ciasteczkiem `refresh_token`
- **WHEN** `GET /api/auth/me` zwraca `401 Unauthorized`
- **THEN** mechanizm _single-flight refresh_ wymienia token przez `POST /api/auth/refresh`, ponawia `GET /api/auth/me` i poprawnie wyświetla dane użytkownika bez wylogowywania

#### Scenariusz: Izolacja danych po przełączeniu konta

- **GIVEN** Użytkownik A wylogował się z Dashboardu
- **WHEN** w tej samej karcie przeglądarki loguje się Użytkownik B i przechodzi na `/`
- **THEN** Dashboard wyświetla wyłącznie dane Użytkownika B (brak pozostałości danych Użytkownika A z cache TanStack Query)

---

### REQ-WEB-09: Karta statusu API i bazy danych (`GET /api/health`, `GET /api/health/ready`)

Dashboard (`/`) zawiera kartę statusu infrastruktury, pobierającą dane równolegle z publicznych endpointów `GET /api/health` oraz `GET /api/health/ready` za pomocą `@tanstack/react-query`.

- Karta rozróżnia i czytelnie prezentuje (kolorem **oraz** tekstem/ikoną — nie samym kolorem) cztery stany:
  1. **Ładowanie (checking):** informuje, że trwa sprawdzanie statusu.
  2. **Sprawny (OK):** `GET /api/health` zwraca `200` (`status: 'ok'`) i `GET /api/health/ready` zwraca `200` (`status: 'ok'`, `database: 'up'`). Prezentuje m.in. status API, status bazy danych, `uptimeSeconds` i czas ostatniego sprawdzenia (`timestamp`).
  3. **Zdegradowany (degraded — `503`):** `GET /api/health` zwraca `200` (`status: 'ok'`), ale `GET /api/health/ready` zwraca `503` (`status: 'error'`, `database: 'down'`) lub inny błąd. Jasno komunikuje, że proces API działa, natomiast baza danych PostgreSQL jest niedostępna.
  4. **Offline (niedostępny):** `GET /api/health` kończy się błędem sieciowym, timeoutem lub błędem `5xx`. Jasno komunikuje brak połączenia z API bez przerywania działania pozostałych sekcji Dashboardu.
- Karta zawiera przycisk „Odśwież status”, który wyzwala ponowne pobranie obu endpointów przez TanStack Query.
- Karta nie ujawnia wewnętrznych szczegółów połączenia z bazą danych, `DATABASE_URL` ani stack trace'ów.

#### Scenariusz: Stan OK — API i baza danych działają poprawnie

- **GIVEN** `GET /api/health` odpowiada `200 OK` (`status: "ok"`, `uptimeSeconds: 120`) i `GET /api/health/ready` odpowiada `200 OK` (`status: "ok"`, `database: "up"`)
- **WHEN** użytkownik wyświetla Dashboard `/`
- **THEN** karta statusu pokazuje stan sprawny (OK) dla API oraz bazy danych PostgreSQL
- **AND** wyświetla czas działania procesu (`uptimeSeconds`) i znacznik czasu ostatniego sprawdzenia

#### Scenariusz: Stan degraded — API działa, baza danych niedostępna (`503`)

- **GIVEN** `GET /api/health` odpowiada `200 OK` (`status: "ok"`), ale `GET /api/health/ready` odpowiada `503 Service Unavailable` z ciałem `{ "status": "error", "service": "alert-cenowy-api", "timestamp": "...", "database": "down" }`
- **WHEN** użytkownik wyświetla Dashboard `/`
- **THEN** karta statusu wyraźnie rozróżnia status procesu API (działa) od statusu bazy danych (niedostępna / degraded)
- **AND** nie zgłasza nieobsłużonego błędu w UI i nie ujawnia żadnych szczegółów konfiguracyjnych bazy

#### Scenariusz: Stan offline — brak połączenia z API

- **GIVEN** żądanie `GET /api/health` kończy się błędem sieciowym (np. wyłączony backend)
- **WHEN** użytkownik wyświetla lub odświeża Dashboard `/`
- **THEN** karta statusu przechodzi w czytelny stan offline (API niedostępne)
- **AND** reszta układu Dashboardu (nagłówek, przycisk Wyloguj, placeholder Watchers) pozostaje poprawnie wyrenderowana i dostępna

#### Scenariusz: Ręczne odświeżenie statusu

- **GIVEN** karta statusu wyświetla bieżące wyniki (np. stan degraded lub OK)
- **WHEN** użytkownik klika przycisk „Odśwież status”
- **THEN** aplikacja ponownie wywołuje `GET /api/health` oraz `GET /api/health/ready`
- **AND** po otrzymaniu nowych odpowiedzi aktualizuje widoczny stan (np. z degraded na OK)

---

### REQ-WEB-10: Moduł zarządzania alertami (Watchers) na Dashboardzie (`/`)

Zastępuje dotychczasową sekcję placeholder (`WatchersPlaceholder.tsx`) na chronionym Dashboardzie (`/`) pełnym, responsywnym i dostępnym modułem zarządzania alertami cenowymi (`Watchers`) w języku polskim (`i18next`), komunikującym się z REST API (`/api/watchers`) poprzez istniejącego `apiClient` i `@tanstack/react-query`.

Moduł udostępnia:

- nagłówek sekcji z przyciskiem „Dodaj alert”,
- filtry listy (platforma: Wszystkie / OLX / Vinted; status: Wszystkie / Aktywne / Wstrzymane),
- listę alertów użytkownika z czytelną prezentacją nazwy, platformy, trybu wyszukiwania (`query` + zakres cen lub skrócony/klikalny `searchUrl`), podsumowania ustawień AI (progi pewności, wskaźnik analizy zdjęć, skrócone wymagania tekstowe jeśli ustawione), przełącznika aktywności `isActive` oraz akcji „Edytuj” i „Usuń”,
- obsługę stanów: ładowanie, stan pusty (oddzielny dla braku jakichkolwiek alertów i braku wyników po zastosowaniu filtrów), błąd pobierania z przyciskiem „Spróbuj ponownie”,
- formularz tworzenia i edycji alertu (modal/panel) oraz dedykowany dialog potwierdzenia usunięcia (bez natywnych `window.confirm` / `window.alert`).

Nie wyświetla fałszywych rekordów ogłoszeń ani danych z Etapu 8 (`Listing` / `PriceHistory`).

#### Scenariusz: Zastąpienie placeholdera realnym modułem Watchers na Dashboardzie

- **GIVEN** zalogowany użytkownik otwiera Dashboard `/`
- **WHEN** strona zakończy ładowanie danych
- **THEN** w miejscu dawnego placeholdera widoczny jest moduł „Twoje alerty” z przyciskiem „Dodaj alert”, filtrami i listą alertów pobraną z `GET /api/watchers`
- **AND** w interfejsie nie ma już tekstu „Etap 5 — wkrótce”

---

### REQ-WEB-11: Dostępność (a11y), język UI i responsywność (RWD)

Aplikacja spełnia podstawowe standardy jakości UI i dostępności (WCAG):

- Wszystkie teksty widoczne dla użytkownika (etykiety, przyciski, nagłówki, błędy, stany ładowania, tytuł dokumentu HTML, atrybut `lang="pl"`) są napisane po polsku; kod, nazwy plików i identyfikatory pozostają po angielsku.
- Struktura dokumentu wykorzystuje semantyczny HTML (`<main>`, `<header>`, `<nav>`, `<section>`, `<form>`, nagłówki w logicznej hierarchii z pojedynczym `<h1>` na ekran).
- Każde pole formularza ma jawnie powiązany `<label htmlFor="...">` (nie tylko `placeholder`), poprawne atrybuty `type`, `name` oraz `autoComplete` (`email`, `current-password`, `new-password`).
- Komunikaty błędów i walidacji są ogłaszane technologiom asystującym (`role="alert"`, `aria-invalid`, `aria-describedby`).
- Wszystkie interaktywne kontrolki (linki, przyciski, pola) są obsługiwane z klawiatury (`Tab`, `Enter`, `Space`) z widocznym stanem fokusu (`focus-visible`).
- Statusy (np. OK / degraded / offline w karcie statusu) nie polegają wyłącznie na kolorze — zawierają jednoznaczny tekst.
- Układ jest responsywny dla urządzeń mobilnych (np. `375px` szerokości, brak poziomego scrolla) oraz desktopowych (np. `1280px+`), z czytelnym kontrastem tekstu i odpowiednimi rozmiarami celów dotykowych.

#### Scenariusz: Nawigacja klawiaturą i dostępność formularzy

- **GIVEN** użytkownik korzysta wyłącznie z klawiatury na `/login` lub `/register`
- **WHEN** przechodzi między polami klawiszem `Tab` i zatwierdza formularz klawiszem `Enter`
- **THEN** każde pole jest powiązane z `<label>`, fokus jest wyraźnie widoczny, a błędy walidacji mają `role="alert"` i są powiązane przez `aria-invalid` / `aria-describedby`

#### Scenariusz: Responsywność na ekranie mobilnym i desktopowym

- **GIVEN** aplikacja jest otwarta w przeglądarce
- **WHEN** viewport ma szerokość mobilną (np. `375x812`) oraz desktopową (np. `1280x720`)
- **THEN** na żadnym z ekranów (`/login`, `/register`, `/`) nie występuje poziome przewijanie strony (`overflow-x`), a wszystkie przyciski i formularze pozostają czytelne i użyteczne

---

### REQ-WEB-12: Testy jednostkowe/komponentowe, Playwright E2E i integracja z `npm run guardrails`

Aplikacja `@alert-cenowy/web` jest w pełni włączona do procesów weryfikacji jakości monorepo:

- **Testy jednostkowe i komponentowe** (Vitest + React Testing Library + `jsdom`) pokrywają co najmniej:
  - `apiClient` (nagłówek `Authorization`, `credentials: 'include'`, parsowanie błędów NestJS, _single-flight refresh_ przy równoległych `401`, brak pętli na endpointach auth i ponownym `401`),
  - `AuthContext` i bootstrap sesji (odtworzenie sesji, brak zapisu w `localStorage`/`sessionStorage`, błąd bootstrapu, wylogowanie),
  - ochronę tras (`ProtectedRoute`, `GuestOnlyRoute`, fallback `*`),
  - formularze `/login` i `/register` (walidacja, wysyłka, obsługa `400`/`401`/`409` i błędów sieci),
  - Dashboard (`/`) — profil użytkownika, stany karty statusu (`OK` / `degraded 503` / `offline` / ręczne odświeżenie), placeholder Watchers.
- **Testy E2E Playwright** (w istniejącym `e2e/` i `playwright.config.ts`) uruchamiają API oraz `apps/web` i weryfikują pełny przepływ użytkownika w Chromium:
  - rejestracja nowego użytkownika przez UI -> przekierowanie na `/` -> widoczny e-mail użytkownika i karta statusu API/DB,
  - odświeżenie strony na `/` -> sesja utrzymana przez ciasteczko `HttpOnly` (brak tokenów w `localStorage`/`sessionStorage`),
  - wylogowanie -> przekierowanie na `/login` -> ponowne wejście na `/` przekierowuje na `/login`,
  - ponowne logowanie tymi samymi danymi (oraz błąd `401` dla złego hasła),
  - ochrona tras (`GuestOnlyRoute` przekierowuje zalogowanego z `/login` na `/`) oraz trasa fallback `*`.
- **Integracja z `npm run guardrails`:**
  - `lint` (ESLint 9) obejmuje pliki `apps/web/` (w tym reguły React/TypeScript),
  - `format` / `format:check` (Prettier) obejmuje pliki źródłowe `apps/web/` (w tym `.ts`, `.tsx`, `.css`, `.html`, `.json`),
  - `build` buduje również `@alert-cenowy/web`,
  - `test:unit` uruchamia testy jednostkowe `@alert-cenowy/web`,
  - `test:e2e` uruchamia zaktualizowane testy Playwright (obok istniejących testów API E2E),
  - `audit` obejmuje zależności produkcyjne i developerskie całego workspace'u (w tym `@alert-cenowy/web`).

#### Scenariusz: Pełna bramka jakości `npm run guardrails` przechodzi na zielono

- **GIVEN** implementacja `apps/web/` oraz testy jednostkowe i E2E zostały ukończone
- **WHEN** uruchamiane jest polecenie `npm run guardrails` w katalogu głównym repozytorium
- **THEN** wszystkie etapy (`lint`, `format:check`, `audit`, `build`, `test:unit`, `test:e2e`) obejmują `@alert-cenowy/web` i kończą się kodem wyjścia `0`

#### Scenariusz: Przepływ E2E rejestracji, odświeżenia sesji i wylogowania w Chromium

- **GIVEN** uruchomione są `@alert-cenowy/api` (z dostępną bazą PostgreSQL) oraz `@alert-cenowy/web`
- **WHEN** Playwright w Chromium rejestruje nowego użytkownika na `/register`, odświeża stronę `/`, sprawdza status API/DB oraz magazyn przeglądarki, wylogowuje się i loguje ponownie na `/login`
- **THEN** wszystkie asercje przechodzą pomyślnie, a `localStorage` i `sessionStorage` pozostają wolne od tokenów JWT

---

### REQ-WEB-13: Wyświetlanie listy alertów, filtrowanie i izolacja cache

Moduł Watchers pobiera listę alertów przez `GET /api/watchers` (z opcjonalnymi query params `platform` i `isActive`) z wykorzystaniem `@tanstack/react-query`.

- Klucz cache zawiera identyfikator użytkownika (`user.id`) oraz aktywne filtry, aby uniemożliwić wyciek danych między kontami.
- Przy wylogowaniu lub błędzie odświeżenia sesji cache Watchers jest czyszczony razem z resztą prywatnego cache TanStack Query (zgodnie z `REQ-WEB-07` i `REQ-WEB-08`).
- Gdy serwer zwróci `401 Unauthorized` (np. wygasły `accessToken`), żądania `/api/watchers` korzystają z istniejącego mechanizmu _single-flight refresh_ w `apiClient`.

#### Scenariusz: Stan pusty dla nowego użytkownika bez alertów

- **GIVEN** zalogowany użytkownik nie posiada żadnego alertu (`GET /api/watchers` zwraca `[]`)
- **WHEN** przegląda sekcję „Twoje alerty” na Dashboardzie `/`
- **THEN** widzi czytelny stan pusty po polsku z zachętą i przyciskiem „Dodaj pierwszy alert” (który otwiera formularz tworzenia)

#### Scenariusz: Filtrowanie listy i brak wyników dla wybranego filtra

- **GIVEN** użytkownik ma wyłącznie aktywne alerty `OLX`
- **WHEN** wybiera filtr platformy `VINTED`
- **THEN** aplikacja wywołuje `GET /api/watchers?platform=VINTED`
- **AND** wyświetla komunikat o braku alertów spełniających kryteria filtrowania wraz z możliwością wyczyszczenia filtrów

#### Scenariusz: Błąd pobierania listy alertów i ponowienie próby

- **GIVEN** `GET /api/watchers` kończy się błędem sieciowym lub `5xx`
- **WHEN** Dashboard renderuje sekcję Watchers
- **THEN** widoczny jest czytelny komunikat błędu po polsku (`role="alert"`) oraz przycisk „Spróbuj ponownie”, który ponawia zapytanie
- **AND** pozostałe sekcje Dashboardu (profil użytkownika, karta statusu API/DB) pozostają w pełni sprawne

#### Scenariusz: Izolacja cache listy alertów przy przełączeniu konta

- **GIVEN** Użytkownik A widział swoje alerty na `/` i kliknął „Wyloguj”
- **WHEN** w tej samej karcie loguje się Użytkownik B
- **THEN** Użytkownik B nigdy nie widzi alertów Użytkownika A (nawet chwilowo podczas ładowania)

---

### REQ-WEB-14: Formularz tworzenia i edycji alertu (`POST /api/watchers`, `PATCH /api/watchers/:id`)

Formularz tworzenia i edycji alertu wykorzystuje `@tanstack/react-form` oraz wyłącznie stałe i helpery walidacyjne z `@alert-cenowy/shared`.

- Użytkownik wybiera:
  - nazwę alertu (`name`),
  - platformę (`OLX` lub `VINTED`),
  - **tryb wyszukiwania** (jawny przełącznik radiowy / zakładki):
    - **Fraza i ceny:** pola `query`, opcjonalnie `minPrice`, `maxPrice`,
    - **Gotowy link:** pole `searchUrl` z podpowiedzią wymaganej domeny (`https://www.olx.pl/...` lub `https://www.vinted.pl/...`),
  - opcjonalną sekcję konfiguracji AI: `aiRequirements`, `aiMatchThreshold` (domyślnie `75`), `aiReviewThreshold` (domyślnie `45`), `aiAnalyzeImages` (domyślnie wyłączony),
  - status aktywności `isActive` (domyślnie włączony przy tworzeniu).
- Walidacja po stronie klienta dokładnie odzwierciedla reguły z `REQ-WATCHERS-03` i `REQ-WATCHERS-06` (w tym sprawdzenie `minPrice <= maxPrice`, `aiReviewThreshold <= aiMatchThreshold`, zgodności `searchUrl` z wybraną platformą).
- Podczas przełączenia trybu wyszukiwania w trybie edycji (z `query` na `searchUrl` lub odwrotnie) aplikacja wysyła w `PATCH` jawne `null` dla pól należących do poprzedniego trybu (np. `query: null, minPrice: null, maxPrice: null`), aby stan wynikowy przeszedł walidację backendu.
- Podczas zapisu przycisk zatwierdzania jest zablokowany (ochrona przed podwójnym wysłaniem).
- Po sukcesie (`201`/`200`): formularz się zamyka, lista alertów odświeża się automatycznie (unieważnienie cache TanStack Query), a użytkownik otrzymuje czytelne potwierdzenie (`role="status"`).
- Błędy z API (`400`, `404`, błąd sieci/`5xx`) są mapowane na zrozumiałe komunikaty po polsku w `role="alert"`; formularz pozostaje otwarty, aby użytkownik nie stracił wpisanych danych.

#### Scenariusz: Poprawne utworzenie alertu w trybie frazy

- **GIVEN** zalogowany użytkownik otworzył formularz „Dodaj alert”
- **WHEN** wpisuje nazwę „Laptop Dell”, wybiera platformę `OLX`, tryb „Fraza i ceny”, frazę „dell latitude”, ceny `1000`–`2500` i klika „Zapisz alert”
- **THEN** aplikacja wysyła `POST /api/watchers` z poprawnym payloadem (bez pól `searchUrl`)
- **AND** po `201 Created` zamyka formularz i nowy alert pojawia się na liście

#### Scenariusz: Poprawne utworzenie alertu w trybie gotowego linku z konfiguracją AI

- **GIVEN** zalogowany użytkownik otworzył formularz „Dodaj alert”
- **WHEN** wpisuje nazwę „Buty New Balance”, wybiera `VINTED`, tryb „Gotowy link”, wkleja `https://www.vinted.pl/catalog?search_text=new%20balance`, wpisuje wymagania AI, ustawia progi `80` / `50`, włącza analizę zdjęć i wysyła formularz
- **THEN** aplikacja wysyła `POST /api/watchers` z `searchUrl` (bez `query`, `minPrice`, `maxPrice`) oraz wartościami AI
- **AND** po `201 Created` nowy alert jest widoczny na liście wraz z informacją o aktywnej analizie zdjęć

#### Scenariusz: Walidacja po stronie klienta blokuje niepoprawne dane

- **GIVEN** użytkownik wypełnia formularz alertu
- **WHEN** wprowadza `minPrice > maxPrice`, **lub** `aiReviewThreshold > aiMatchThreshold`, **lub** link `olx.pl` dla platformy `VINTED`, **lub** link `http://`
- **THEN** żądanie HTTP nie zostaje wysłane
- **AND** pod odpowiednimi polami widoczne są czytelne komunikaty walidacyjne po polsku (`role="alert"`, `aria-invalid`, `aria-describedby`)

#### Scenariusz: Edycja alertu i przełączenie trybu wyszukiwania

- **GIVEN** na liście istnieje alert `OLX` utworzony w trybie frazy (`query: "rower"`, `minPrice: 500`, `maxPrice: 1200`)
- **WHEN** użytkownik klika „Edytuj”, przełącza tryb na „Gotowy link”, wpisuje `https://www.olx.pl/oferty/q-rower/` i zapisuje zmiany
- **THEN** aplikacja wysyła `PATCH /api/watchers/:id` z `searchUrl` oraz jawnym `query: null`, `minPrice: null`, `maxPrice: null`
- **AND** po `200 OK` zamyka formularz i aktualizuje wpis na liście

#### Scenariusz: Zachowanie danych formularza przy błędzie API

- **GIVEN** użytkownik wypełnił formularz i serwer zwraca `400 Bad Request` lub `500 Internal Server Error`
- **WHEN** `apiClient` przekazuje błąd
- **THEN** formularz pozostaje otwarty z wprowadzonymi wartościami
- **AND** wyświetla czytelny komunikat błędu po polsku w `role="alert"` i ponownie odblokowuje przycisk zapisu

---

### REQ-WEB-15: Przełącznik aktywności (`isActive`) i usuwanie alertu z potwierdzeniem

Każdy element listy alertów udostępnia:

1. **Przełącznik aktywności (`isActive`):**
   - kliknięcie wysyła `PATCH /api/watchers/:id` z `{ isActive: !watcher.isActive }`,
   - w trakcie zapisu kontrolka jest tymczasowo zablokowana (zapobiega równoległym sprzecznym żądaniom),
   - w przypadku błędu API stan pozostaje zgodny z danymi serwera i wyświetlany jest komunikat błędu (`role="alert"`).
2. **Usuwanie alertu:**
   - kliknięcie „Usuń” otwiera dostępny dialog potwierdzenia (`role="dialog"`, `aria-modal="true"`) z nazwą usuwanego alertu oraz przyciskami „Anuluj” i „Usuń alert”,
   - potwierdzenie wysyła `DELETE /api/watchers/:id`; po `204 No Content` dialog się zamyka, a alert znika z listy (odświeżenie cache),
   - kliknięcie „Anuluj” lub naciśnięcie `Escape` zamyka dialog bez wysyłania żądania.

#### Scenariusz: Szybkie wstrzymanie i wznowienie alertu

- **GIVEN** na liście widoczny jest aktywny alert (`isActive: true`)
- **WHEN** użytkownik klika przełącznik aktywności przy tym alercie
- **THEN** aplikacja wysyła `PATCH /api/watchers/:id` z `{ isActive: false }`
- **AND** po `200 OK` status alertu zmienia się na „Wstrzymany” (zarówno tekstem, jak i stylem wizualnym)

#### Scenariusz: Potwierdzone usunięcie alertu

- **GIVEN** na liście widoczny jest alert „iPhone 13”
- **WHEN** użytkownik klika „Usuń”, a następnie w dialogu potwierdzenia klika „Usuń alert”
- **THEN** aplikacja wysyła `DELETE /api/watchers/:id`
- **AND** po `204 No Content` dialog się zamyka i alert „iPhone 13” nie jest już widoczny na liście

#### Scenariusz: Anulowanie usunięcia alertu

- **GIVEN** użytkownik otworzył dialog potwierdzenia usunięcia alertu „iPhone 13”
- **WHEN** klika „Anuluj” lub naciska klawisz `Escape`
- **THEN** dialog się zamyka, żadne żądanie `DELETE` nie jest wysyłane, a alert pozostaje na liście

---

### REQ-WEB-16: Dostępność (a11y), język polski i RWD modułu Watchers

Moduł Watchers spełnia standardy dostępności i responsywności zgodne z `REQ-WEB-11`:

- wszystkie teksty, etykiety, podpowiedzi, stany i komunikaty błędów pochodzą z `src/i18n/locales/pl.json`,
- status alertu („Aktywny” / „Wstrzymany”) oraz platforma (`OLX` / `Vinted`) są oznaczone tekstem, nie samym kolorem,
- formularz i dialog potwierdzenia są w pełni obsługiwane klawiaturą (`Tab`, `Enter`, `Escape`) z widocznym fokusem (`focus-visible`), pułapką fokusu (`useDialogFocusTrap`) i poprawnymi atrybutami ARIA (`role="dialog"`, `aria-modal="true"`, `aria-labelledby`, `<label htmlFor>`, `role="alert"`, `aria-invalid`, `aria-describedby`),
- na szerokości `375px` oraz `1280px+` nie występuje poziome przewijanie strony (`overflow-x`), a długie `searchUrl` i `aiRequirements` poprawnie się zawijają/obcinają bez rozpychania układu.

#### Scenariusz: Responsywność listy i formularza na urządzeniu mobilnym

- **GIVEN** użytkownik otwiera Dashboard `/` na viewport `375x812`
- **WHEN** przegląda listę alertów z długim `searchUrl` oraz otwiera formularz „Dodaj alert” i dialog usuwania
- **THEN** na stronie nie pojawia się poziomy scrollbar, a wszystkie przyciski i pola formularza są czytelne i dostępne

---

### REQ-WEB-17: Testy jednostkowe/komponentowe i Playwright E2E dla modułu Watchers

- **Vitest + RTL (`apps/web/`):** pokrywa listę alertów (ładowanie, stan pusty, błąd + retry, filtry), formularz tworzenia/edycji (oba tryby wyszukiwania, walidację klienta, jawne `null` przy zmianie trybu, zachowanie danych przy błędzie API), przełącznik `isActive` (sukces i błąd) oraz usuwanie z dialogiem potwierdzenia (anulowanie i potwierdzenie).
- **Playwright E2E (`e2e/`):** weryfikuje w Chromium pełny przepływ zalogowanego użytkownika: utworzenie alertu `OLX` (tryb frazy) i `VINTED` (tryb `searchUrl` z ustawieniami AI), filtrowanie, przełączenie `isActive`, edycję, odświeżenie strony (trwałość danych z PostgreSQL), anulowanie i potwierdzenie usunięcia oraz izolację danych między dwoma kontami.

#### Scenariusz: Przepływ E2E pełnego CRUD Watchers w Chromium

- **GIVEN** uruchomione są `@alert-cenowy/api` (z PostgreSQL) oraz `@alert-cenowy/web`
- **WHEN** Playwright rejestruje Użytkownika A, tworzy alert `OLX` i `VINTED`, filtruje listę, wstrzymuje alert, edytuje go, odświeża stronę, usuwa alert po potwierdzeniu, a następnie loguje się jako Użytkownik B
- **THEN** wszystkie asercje przechodzą pomyślnie, a Użytkownik B nie widzi alertów Użytkownika A

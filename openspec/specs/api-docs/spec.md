# API Docs (Swagger / OpenAPI) — Baseline Specification

## Domain

Interactive OpenAPI 3.x / Swagger UI documentation (`/api/docs`, `/api/docs-json`), `SWAGGER_ENABLED` flag, `Bearer` JWT authorization, `HttpOnly` cookie browser testing, and clean `@alert-cenowy/shared` dependency boundaries for `@alert-cenowy/api`.

## Requirements

### REQ-DOCS-01: Udostępnienie Swagger UI i specyfikacji OpenAPI JSON
Aplikacja `@alert-cenowy/api` udostępnia dokumentację OpenAPI dla zarejestrowanych endpointów REST pod globalnym prefiksem `/api`:
- Interaktywny interfejs **Swagger UI** pod ścieżką **`/api/docs`**.
- Surowa specyfikacja **OpenAPI JSON** (wersja OpenAPI 3.x generowana przez NestJS) pod ścieżką **`/api/docs-json`**.
- Dokumentacja zawiera czytelny tytuł, krótki opis projektu **Alert Cenowy (OLX & Vinted)** oraz wersję API, a także podział endpointów na logiczne tagi (co najmniej `health` i `auth`).
- Dokumentacja respektuje globalny prefiks `/api` — wszystkie ścieżki wywołań z „Try it out” w Swagger UI kierują na `/api/...` (np. `/api/health`, `/api/auth/login`), bez duplikacji `/api/api/...`.

#### Scenariusz: Pobranie specyfikacji OpenAPI JSON w trybie deweloperskim
- **GIVEN** aplikacja `@alert-cenowy/api` jest uruchomiona z włączonym Swaggerem (np. `NODE_ENV=development` lub brak `NODE_ENV`)
- **WHEN** klient wysyła `GET /api/docs-json`
- **THEN** serwer odpowiada statusem HTTP `200 OK` i typem treści `application/json`
- **AND** zwrócony obiekt jest poprawnym dokumentem OpenAPI 3.x (`openapi`, `info`, `paths`, `components`)
- **AND** w `paths` występują wszystkie obecne ścieżki `/api/health`, `/api/health/ready`, `/api/auth/register`, `/api/auth/login`, `/api/auth/refresh`, `/api/auth/logout`, `/api/auth/me` (bez duplikatu `/api/api/...`)

#### Scenariusz: Dostępność interfejsu Swagger UI w przeglądarce
- **GIVEN** aplikacja `@alert-cenowy/api` działa na `localhost` z włączonym Swaggerem
- **WHEN** użytkownik lub przeglądarka Chromium otwiera `/api/docs`
- **THEN** strona ładuje się statusem HTTP `200 OK`
- **AND** widoczne są sekcje (tagi) `health` oraz `auth` oraz przycisk `Authorize`
- **AND** nie występują krytyczne błędy konsoli uniemożliwiające korzystanie z UI

---

### REQ-DOCS-02: Kontrola dostępności dokumentacji flagą `SWAGGER_ENABLED`
Dostępność endpointów `/api/docs` oraz `/api/docs-json` musi być sterowana zmienną środowiskową **`SWAGGER_ENABLED`**:
- Gdy `SWAGGER_ENABLED` nie jest ustawiona: dokumentacja jest **włączona**, jeśli `NODE_ENV !== 'production'`, oraz **wyłączona**, jeśli `NODE_ENV === 'production'`.
- Gdy `SWAGGER_ENABLED=true`: dokumentacja jest włączona (również gdy potrzebna np. na środowisku testowym).
- Gdy `SWAGGER_ENABLED=false`: dokumentacja jest wyłączona (niezależnie od `NODE_ENV`).
- Gdy dokumentacja jest wyłączona, `/api/docs` oraz `/api/docs-json` nie są rejestrowane i zwracają HTTP `404 Not Found` (nie wpływając na działanie `/api/health` ani `/api/auth/*`).
- Zmienna `SWAGGER_ENABLED` jest udokumentowana w `.env.example` z bezpieczną wartością przykładową/opisem zachowania domyślnego.

#### Scenariusz: Domyślne wyłączenie dokumentacji w produkcji
- **GIVEN** aplikacja `@alert-cenowy/api` jest uruchomiona z `NODE_ENV=production` i bez ustawionej zmiennej `SWAGGER_ENABLED`
- **WHEN** klient wysyła `GET /api/docs` lub `GET /api/docs-json`
- **THEN** serwer odpowiada statusem HTTP `404 Not Found`
- **AND** endpointy `/api/health` oraz `/api/auth/*` działają normalnie

#### Scenariusz: Jawne wyłączenie dokumentacji poza produkcją
- **GIVEN** aplikacja `@alert-cenowy/api` jest uruchomiona z `NODE_ENV=development` oraz `SWAGGER_ENABLED=false`
- **WHEN** klient wysyła `GET /api/docs` lub `GET /api/docs-json`
- **THEN** serwer odpowiada statusem HTTP `404 Not Found`

#### Scenariusz: Jawne włączenie dokumentacji przy `NODE_ENV=production`
- **GIVEN** aplikacja `@alert-cenowy/api` jest uruchomiona z `NODE_ENV=production` oraz `SWAGGER_ENABLED=true`
- **WHEN** klient wysyła `GET /api/docs-json`
- **THEN** serwer odpowiada statusem HTTP `200 OK` z poprawną specyfikacją OpenAPI

#### Scenariusz: Niepoprawna wartość `SWAGGER_ENABLED`
- **GIVEN** zmienna `SWAGGER_ENABLED` ma wartość inną niż `true`/`false` (np. literówka `yes` lub `123`)
- **WHEN** aplikacja uruchamia konfigurację Swaggera
- **THEN** aplikacja nie włącza przypadkowo dokumentacji na środowisku produkcyjnym (bezpieczny *fail-safe*: przy `NODE_ENV=production` pozostaje wyłączona) albo sygnalizuje błąd konfiguracyjny

---

### REQ-DOCS-03: Dokumentacja endpointów modułu `health`
Specyfikacja OpenAPI musi dokładnie opisywać oba endpointy modułu `health` (publiczne, bez wymaganej autoryzacji):
- `GET /api/health`:
  - odpowiedź `200 OK` zgodna ze schematem `HealthResponse` (`status: 'ok'`, `service`, `timestamp` w formacie ISO 8601, `uptimeSeconds` jako nieujemna liczba całkowita).
- `GET /api/health/ready`:
  - odpowiedź `200 OK` zgodna ze schematem `ReadinessResponse` (`status: 'ok'`, `service`, `timestamp`, `database: 'up'`),
  - odpowiedź `503 Service Unavailable` zgodna ze schematem `ReadinessResponse` (`status: 'error'`, `service`, `timestamp`, `database: 'down'`).

#### Scenariusz: Weryfikacja kontraktów `health` w OpenAPI JSON
- **GIVEN** specyfikacja `/api/docs-json` została pobrana
- **WHEN** sprawdzane są operacje `GET /api/health` i `GET /api/health/ready`
- **THEN** obie operacje są przypisane do tagu `health` i nie wymagają schematu bezpieczeństwa `bearer`
- **AND** `GET /api/health` dokumentuje odpowiedź `200` z polami `status`, `service`, `timestamp`, `uptimeSeconds`
- **AND** `GET /api/health/ready` dokumentuje odpowiedzi `200` (`database: 'up'`) oraz `503` (`database: 'down'`)

---

### REQ-DOCS-04: Dokumentacja endpointów modułu `auth` i schematów błędów
Specyfikacja OpenAPI musi dokładnie opisywać wszystkie `5` endpointów modułu `auth` (pod tagiem `auth`) wraz z ograniczeniami walidacji i nagłówkami ciasteczek:
- `POST /api/auth/register` (publiczny):
  - ciało żądania: `email` (wymagany, format email, maks. `254` znaków, normalizacja `trim` + `toLowerCase`), `password` (wymagany, `8..128` znaków — polityka NIST),
  - odpowiedzi: `201 Created` z `AuthResponse` (`{ user: { id, email, createdAt }, accessToken }`) + udokumentowany nagłówek `Set-Cookie` ustawiający `refresh_token` (`HttpOnly`, `SameSite=Strict`, `Path=/api/auth`, `Max-Age` dla TTL `7d`, `Secure` zależne od `AUTH_COOKIE_SECURE`), błędy `400 Bad Request` (niepoprawny email/hasło lub nadmiarowe pola z powodu `forbidNonWhitelisted`) oraz `409 Conflict` (duplikat emaila).
- `POST /api/auth/login` (publiczny):
  - ciało żądania: `email` (wymagany, format email, maks. `254` znaków), `password` (wymagany, niepusty, maks. `128` znaków),
  - odpowiedzi: `200 OK` z `AuthResponse` + `Set-Cookie: refresh_token`, błędy `400 Bad Request` oraz `401 Unauthorized` (generyczny błąd chroniący przed *user enumeration*).
- `POST /api/auth/refresh` (publiczny, oparty na ciasteczku):
  - **nie wymaga JSON body** — korzysta wyłącznie z ciasteczka `HttpOnly` `refresh_token` (przesyłanego automatycznie przez przeglądarkę na tym samym originie),
  - odpowiedzi: `200 OK` z `AuthResponse` + rotacja ciasteczka `Set-Cookie: refresh_token`, błąd `401 Unauthorized` (brak/nieprawidłowy/wygasły/unieważniony lub ponownie użyty token; czyści ciasteczko).
- `POST /api/auth/logout` (publiczny, idempotentny, oparty na ciasteczku):
  - **nie wymaga JSON body** — czyści ciasteczko `refresh_token` i unieważnia bieżącą sesję w bazie (jeśli istnieje),
  - odpowiedź: `204 No Content` (wraz z nagłówkiem `Set-Cookie` czyszczącym `refresh_token`).
- `GET /api/auth/me` (chroniony przez `JwtAuthGuard`):
  - wymaga schematu bezpieczeństwa `bearer` (`Authorization: Bearer <accessToken>`),
  - odpowiedzi: `200 OK` z `AuthUser` (`{ id, email, createdAt }`) oraz `401 Unauthorized` (brak/niepoprawny/wygasły `accessToken`, użycie `refreshToken` lub usunięty użytkownik).

W żadnym schemacie żądania ani odpowiedzi OpenAPI nie może występować pole `passwordHash` ani `refreshToken` w JSON body.

#### Scenariusz: Weryfikacja kontraktów i kodów odpowiedzi `auth` w OpenAPI JSON
- **GIVEN** specyfikacja `/api/docs-json` została pobrana
- **WHEN** sprawdzane są wszystkie operacje pod tagiem `auth`
- **THEN** `POST /api/auth/register` dokumentuje body (`email`, `password`) oraz statusy `201`, `400`, `409`
- **AND** `POST /api/auth/login` dokumentuje body (`email`, `password`) oraz statusy `200`, `400`, `401`
- **AND** `POST /api/auth/refresh` nie wymaga `requestBody` i dokumentuje statusy `200`, `401` oraz informację o ciasteczku `HttpOnly` `refresh_token`
- **AND** `POST /api/auth/logout` nie wymaga `requestBody` i dokumentuje statusy `204` oraz czyszczenie ciasteczka `refresh_token`
- **AND** `GET /api/auth/me` ma zadeklarowane wymaganie bezpieczeństwa `bearer` i dokumentuje statusy `200` (`AuthUser`), `401`
- **AND** schematy `AuthResponse` i `AuthUser` nie zawierają pól `passwordHash`, `password` ani `refreshToken`

---

### REQ-DOCS-05: Autoryzacja `Bearer` JWT w Swagger UI (`Authorize` + `persistAuthorization`)
Swagger UI musi umożliwiać wygodne i bezpieczne testowanie chronionych endpointów (`GET /api/auth/me` oraz przyszłych endpointów z Etapu 5):
- Zdefiniowany jest schemat bezpieczeństwa HTTP **`bearer`** (`scheme: 'bearer'`, `bearerFormat: 'JWT'`, `in: 'header'`).
- Włączona jest opcja **`persistAuthorization: true`**, dzięki czemu wklejony w oknie `Authorize` token `accessToken` pozostaje zapamiętany między odświeżeniami strony Swagger UI w przeglądarce użytkownika.
- Publiczne endpointy (`GET /api/health`, `GET /api/health/ready`, `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/refresh`, `POST /api/auth/logout`) nie są oznaczane jako wymagające `Authorization: Bearer`.

#### Scenariusz: Wywołanie `GET /api/auth/me` po podaniu `accessToken` w Swagger UI
- **GIVEN** użytkownik zalogował się przez `POST /api/auth/login` w Swagger UI i uzyskał `accessToken`
- **WHEN** użytkownik wkleja `accessToken` w oknie `Authorize`, uruchamia `GET /api/auth/me` („Try it out” → „Execute”) i odświeża stronę `/api/docs`
- **THEN** wywołanie `GET /api/auth/me` wysyła nagłówek `Authorization: Bearer <accessToken>` i zwraca `200 OK` z danymi zalogowanego użytkownika
- **AND** po odświeżeniu strony `/api/docs` autoryzacja `Bearer` pozostaje aktywna w UI (`persistAuthorization: true`)

#### Scenariusz: Wywołanie `GET /api/auth/me` bez autoryzacji
- **GIVEN** w Swagger UI nie ustawiono tokena w `Authorize`
- **WHEN** użytkownik wykonuje `GET /api/auth/me`
- **THEN** serwer odpowiada statusem HTTP `401 Unauthorized`

---

### REQ-DOCS-06: Testowanie ciasteczka `HttpOnly` (`refresh_token`) z poziomu przeglądarki
Swagger UI musi umożliwiać pełne przetestowanie cyklu sesji opartego na ciasteczku `HttpOnly` `refresh_token` bez osłabiania jego zabezpieczeń:
- Swagger UI jest serwowany z tego samego origina co API (np. `http://localhost:3000/api/docs` → `/api/auth/...`) i ma włączoną opcję **`withCredentials: true`** dla żądań „Try it out”.
- Przeglądarka automatycznie zapisuje ciasteczko `refresh_token` z odpowiedzi `POST /api/auth/register` lub `POST /api/auth/login` oraz dołącza je do żądań `POST /api/auth/refresh` i `POST /api/auth/logout` (pod warunkiem, że `AUTH_COOKIE_SECURE=false` na lokalnym HTTP lub używane jest HTTPS).
- W opisie dokumentacji (oraz w opisach endpointów `refresh`/`logout`) znajduje się jawna notatka, że:
  - przeglądarka zarządza ciasteczkiem `HttpOnly` `refresh_token` (`SameSite=Strict`, `Path=/api/auth`) automatycznie i nie można go odczytać ani ręcznie wstrzyknąć przez JavaScript/pole formularza,
  - lokalnie po HTTP wymagane jest ustawienie `AUTH_COOKIE_SECURE=false`, aby przeglądarka wysyłała ciasteczko.

#### Scenariusz: Pełny przepływ `register`/`login` → `refresh` → `logout` w przeglądarce
- **GIVEN** aplikacja działa lokalnie na HTTP z `AUTH_COOKIE_SECURE=false` i włączonym Swaggerem
- **WHEN** użytkownik otwiera `http://localhost:3000/api/docs`, wykonuje `POST /api/auth/login` (lub `register`), następnie `POST /api/auth/refresh`, a na końcu `POST /api/auth/logout` i ponownie `POST /api/auth/refresh`
- **THEN** `login`/`register` zwraca `200`/`201` i ustawia w przeglądarce ciasteczko `HttpOnly` `refresh_token`
- **AND** pierwszy `POST /api/auth/refresh` zwraca `200 OK` z nowym `accessToken` i rotuje ciasteczko `refresh_token`
- **AND** `POST /api/auth/logout` zwraca `204 No Content` i czyści ciasteczko `refresh_token`
- **AND** ponowne wywołanie `POST /api/auth/refresh` po wylogowaniu zwraca `401 Unauthorized`

#### Scenariusz: Brak dostępu JavaScript do ciasteczka `refresh_token`
- **GIVEN** użytkownik jest zalogowany przez Swagger UI
- **WHEN** w kontekście strony `/api/docs` sprawdzane jest `document.cookie`
- **THEN** ciasteczko `refresh_token` nie jest widoczne w `document.cookie` (zachowany atrybut `HttpOnly`)

---

### REQ-DOCS-07: Separacja zależności i zgodność z NestJS 11
- Moduł `@nestjs/swagger` jest instalowany wyłącznie w `apps/api/package.json` w linii **`^11.x`** (zgodnej z `@nestjs/core: ^11.0.0`, nie v12).
- Pakiet współdzielony **`packages/shared/` (`@alert-cenowy/shared`)** nie może posiadać żadnej zależności od `@nestjs/swagger` ani dekoratorów Swaggera — kontrakty TypeScript pozostają czyste i niezależne od frameworka HTTP.

#### Scenariusz: Weryfikacja czystości `packages/shared` i wersji zależności
- **GIVEN** zmiana została zaimplementowana
- **WHEN** sprawdzane są pliki `packages/shared/package.json` oraz `apps/api/package.json`
- **THEN** `packages/shared/package.json` nie zawiera `@nestjs/swagger` ani innych pakietów NestJS
- **AND** `apps/api/package.json` używa `@nestjs/swagger` w wersji `^11.x`

---

### REQ-DOCS-08: Bezpieczeństwo dokumentacji i brak regresji
- Treść specyfikacji `/api/docs-json` oraz przykłady w Swagger UI nie zawierają prawdziwych haseł, sekretów JWT, wartości `DATABASE_URL`, tokenów sesyjnych ani rzeczywistych adresów/danych użytkowników.
- Dodanie dekoratorów Swaggera i konfiguracji OpenAPI nie zmienia zachowania `ValidationPipe`, CORS, cookie parsera, guardów ani kontraktów odpowiedzi istniejących endpointów.
- Wszystkie istniejące testy jednostkowe, E2E i `npm run guardrails` przechodzą bez regresji.

#### Scenariusz: Brak wycieku sekretów w `/api/docs-json`
- **GIVEN** aplikacja jest uruchomiona z lokalnymi sekretami JWT i `DATABASE_URL` w środowisku
- **WHEN** sprawdzana jest pełna treść JSON odpowiedzi `GET /api/docs-json`
- **THEN** nie zawiera ona wartości `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `DATABASE_URL` ani haseł

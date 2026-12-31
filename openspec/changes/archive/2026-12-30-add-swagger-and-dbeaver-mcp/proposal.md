# Proposal: Dokumentacja Swagger (OpenAPI) i podpięcie MCP do DBeavera (`add-swagger-and-dbeaver-mcp`)

## Problem i cel biznesowy

Po zaimplementowaniu bazy danych PostgreSQL + Prisma `7.10.1` (Etap 3) oraz modułu autentykacji JWT (Etap 4, niezarchiwizowana jeszcze zmiana `add-jwt-auth`) backend `@alert-cenowy/api` udostępnia już `7` działających endpointów REST w modułach `health` i `auth`. Obecnie jednak brakuje jednego, interaktywnego źródła dokumentacji API (OpenAPI/Swagger), przez co weryfikacja kontraktów i ręczne testowanie przepływów `register` → `login` → `me` → `refresh` → `logout` wymaga używania ręcznych zapytań `curl`/Postman.

Dodatkowo praca programistyczna i diagnostyka schematu bazy danych z poziomu narzędzi AI wymaga bezpiecznego dostępu *read-only* przez MCP do lokalnego PostgreSQL (`alert_cenowy`) zarządzanego w **DBeaver Community**.

Zgodnie z **Etapem 4.5** w [ROADMAP.md](../../../ROADMAP.md) celem zmiany jest:
1. Uruchomienie dokumentacji **Swagger UI (OpenAPI)** dla obecnych endpointów (`health`, `auth`) z obsługą autoryzacji `Bearer` JWT i testowania `HttpOnly` cookie `refresh_token` w przeglądarce — z zachowaniem bezpieczeństwa w środowisku produkcyjnym.
2. Skonfigurowanie i udokumentowanie **serwera MCP do DBeavera / PostgreSQL** w bezpiecznym trybie tylko do odczytu (*read-only*), z poszanowaniem ograniczeń edycji DBeaver Community (`Flatpak`) oraz zasad ochrony sekretów.

## Zakres zmian

### In scope
- Konfiguracja **OpenAPI / Swagger UI** w `@alert-cenowy/api` przy użyciu linii `@nestjs/swagger@^11.x` (zgodnej z NestJS 11 i Express — bez przechodzenia na v12).
- Udostępnienie interaktywnego UI pod `/api/docs` oraz maszynowej specyfikacji OpenAPI JSON pod `/api/docs-json`.
- Kontrola dostępności dokumentacji przez flagę środowiskową `SWAGGER_ENABLED`: domyślnie włączona poza produkcją (`NODE_ENV !== 'production'`), domyślnie wyłączona przy `NODE_ENV=production`; udokumentowanie flagi w `.env.example`.
- Pełne udokumentowanie wszystkich obecnych endpointów:
  - `health`: `GET /api/health`, `GET /api/health/ready` (wraz z odpowiedzią `503`),
  - `auth`: `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/refresh`, `POST /api/auth/logout`, `GET /api/auth/me` (wraz ze schematami żądań/odpowiedzi, kodami błędów `400`/`401`/`409` oraz informacją o ciasteczku `refresh_token`).
- Obsługa autoryzacji **`Bearer` JWT** (`Authorize` + `persistAuthorization`) dla chronionych endpointów (`GET /api/auth/me`).
- Obsługa testowania **`HttpOnly` cookie `refresh_token`** z poziomu przeglądarki (same-origin `/api/docs` + `withCredentials: true`, przepływ `register`/`login` → `refresh` → `logout`) wraz z jawnym opisem, że przeglądarka zarządza ciasteczkiem automatycznie i nie można go wstrzyknąć ręcznie przez JavaScript.
- Zachowanie czystości `packages/shared/` (`@alert-cenowy/shared`) — **brak** zależności od `@nestjs/swagger` w pakiecie współdzielonym.
- Konfiguracja zewnętrznego serwera MCP dla **DBeaver Community `26.3.0` (Flatpak)** — rekomendacja: `dbeaver-mcp-server` (`v1.3.0`) uruchamiany przez `npx -y dbeaver-mcp-server` ze zmienną `DBEAVER_WORKSPACE` wskazującą na workspace Flatpak, bezpiecznym trybem `DBEAVER_READ_ONLY=true` oraz `PATH` do Node `v24.24.0` (alternatywa w pytaniach decyzyjnych: bezpośredni read-only MCP do PostgreSQL).
- Obowiązkowa kopia zapasowa globalnej konfiguracji MCP (`/home/adam/.gemini/config/mcp_config.json.bak-YYYY-MM-DD`) **dopiero po akceptacji planu w Fazie 2**.
- Zwięzła instrukcja w repozytorium (bez haseł i tokenów) dotycząca dodania połączenia `alert_cenowy` (`127.0.0.1:5432`) w DBeaver Community oraz weryfikacji odczytu schematu i tabel (`User`, `Watcher`, `RefreshToken`) przez MCP.

### Out of scope
- Zmiana logiki biznesowej, ścieżek, kontraktów JSON lub atrybutów ciasteczek modułów `health` i `auth` (nie modyfikujemy plików z niezarchiwizowanej zmiany `add-jwt-auth`).
- Dodawanie zależności `@nestjs/swagger` do `packages/shared/`.
- Dokumentowanie nieistniejących jeszcze endpointów przyszłych etapów (np. `Watchers` — Etap 5).
- Modyfikacje danych / operacje zapisu lub DDL przez MCP (domyślnie tryb *read-only*).
- Zakup/instalacja płatnych edycji DBeaver PRO (Lite/Enterprise/Ultimate/Team).
- Zapisywanie jakichkolwiek haseł bazodanowych, tokenów JWT lub tokenów innych serwerów MCP w repozytorium Git.
- Aplikacja frontendowa `apps/web/` oraz automatyczne generowanie klienta SDK z OpenAPI.

## Zweryfikowane ograniczenia i fakty techniczne

1. **Atrybut `SameSite` ciasteczka `refresh_token`:** w rzeczywistej implementacji (`apps/api/src/modules/auth/utils/refresh-token-cookie.ts`) i delta specce `add-jwt-auth` ciasteczko ma atrybut **`SameSite=Strict`** (nie `SameSite=Lax`), `HttpOnly`, `Path=/api/auth` oraz `Secure` sterowane przez `AUTH_COOKIE_SECURE`. Dokumentacja OpenAPI/Swagger musi odzwierciedlać stan faktyczny (`SameSite=Strict`).
2. **DBeaver Community a wbudowany serwer MCP:** na maszynie użytkownika zainstalowany jest **DBeaver Community `26.3.0`** jako Flatpak (`io.dbeaver.DBeaverCommunity`), którego workspace to `/home/adam/.var/app/io.dbeaver.DBeaverCommunity/data/DBeaverData/workspace6`. Oficjalny wbudowany serwer MCP w DBeaverze (Streamable HTTP na porcie `8976`) jest funkcją **wyłącznie płatnych edycji PRO** (Lite/Enterprise/Ultimate/Team) — nie istnieje w Community.
3. **Obecny stan połączeń w DBeaverze:** w `workspace6/General/.dbeaver/data-sources.json` istnieje obecnie wyłącznie przykładowe połączenie SQLite (`DBeaver Sample Database (SQLite)`). Brak jeszcze połączenia do lokalnego PostgreSQL `alert_cenowy` (`127.0.0.1:5432`, kontener Docker `alert-cenowy-postgres` działa i jest `healthy`).
4. **Globalna konfiguracja MCP Antigravity:** znajduje się w `/home/adam/.gemini/config/mcp_config.json`. Przed każdą modyfikacją obowiązkowa jest kopia zapasowa z datą (`mcp_config.json.bak-YYYY-MM-DD`). Zabronione jest wypisywanie istniejących tokenów z tego pliku.

## Wpływ na użytkowników, bezpieczeństwo i dane

- **Bezpieczeństwo produkcyjne API:** domyślne wyłączenie Swagger UI przy `NODE_ENV=production` ogranicza rekonesans powierzchni API na środowiskach produkcyjnych.
- **Brak wycieku danych w OpenAPI:** przykłady i schematy Swagger nie mogą zawierać prawdziwych haseł, sekretów JWT, tokenów `refresh_token`, wartości `passwordHash` ani `DATABASE_URL`. Pole `refreshToken` nie występuje w żadnym schemacie JSON body ani odpowiedzi.
- **Zgodność z `HttpOnly` i izolacja per użytkownik:** Swagger UI nie osłabia ochrony ciasteczka `refresh_token` — przeglądarka sama zarządza jego przesyłaniem na tym samym originie (`localhost:3000`). Weryfikacja `GET /api/auth/me` wymaga poprawnego `Bearer` tokena i nadal respektuje izolację per użytkownik.
- **Bezpieczeństwo dostępu do bazy przez MCP:** tryb `DBEAVER_READ_ONLY=true` chroni lokalną bazę danych przed przypadkowym `INSERT`/`UPDATE`/`DELETE`/`DROP` ze strony narzędzi AI. Hasła połączeń nie trafiają do repozytorium Git; modyfikacja `mcp_config.json` jest poprzedzona kopią zapasową z datą i nie narusza istniejących serwerów MCP.
- **Zewnętrzne serwisy / anty-boty:** zmiana nie komunikuje się z OLX ani Vinted (brak kwestii CAPTCHA/blokad).
- **Współistnienie z `add-jwt-auth`:** zmiana opiera się wyłącznie na istniejących kontrolerach `health` i `auth` oraz nie modyfikuje artefaktów `openspec/changes/add-jwt-auth/`.

## Dotknięte domeny

- `specs/api-docs/` — nowa domena obejmująca Swagger UI (`/api/docs`), OpenAPI JSON (`/api/docs-json`), flagę `SWAGGER_ENABLED`, dokumentację endpointów `health` i `auth`, autoryzację `Bearer` JWT, testowanie `HttpOnly` cookie `refresh_token`, czystość `packages/shared/` i bezpieczeństwo specyfikacji.
- `specs/database-mcp/` — nowa domena obejmująca konfigurację serwera MCP dla DBeaver Community (`Flatpak`) w trybie *read-only*, bezpieczną edycję `mcp_config.json` z kopią zapasową, połączenie z PostgreSQL `alert_cenowy`, weryfikację odczytu schematu/tabel oraz instrukcję bez sekretów w repozytorium.

## Otwarte pytania i decyzje do potwierdzenia przez użytkownika

1. **Wybór serwera MCP dla bazy danych:** czy zatwierdzasz rekomendowany **`dbeaver-mcp-server` (`v1.3.0`)** (odczytuje połączenia bezpośrednio z workspace Flatpak DBeavera i utrzymuje spójność z DBeaverem), czy wolisz **bezpośredni read-only MCP do PostgreSQL** (`@bytebase/dbhub` `v2.9.0` lub `@modelcontextprotocol/server-postgres` `v0.6.2`, niezależny od konfiguracji DBeavera)?
2. **Polityka dostępu *read-only*:** czy potwierdzasz wymuszenie **`DBEAVER_READ_ONLY=true`** (tylko odczyt schematu i `SELECT`, brak możliwości modyfikacji danych/DDL z poziomu MCP)?
3. **Domyślna wartość `SWAGGER_ENABLED`:** czy potwierdzasz regułę: domyślnie `true` poza `production` (`NODE_ENV !== 'production'`), domyślnie `false` przy `NODE_ENV=production`, z możliwością jawnego nadpisania przez `SWAGGER_ENABLED=true|false`?
4. **Sposób dodania połączenia `alert_cenowy` w DBeaver Community:** czy dodasz połączenie ręcznie w GUI DBeavera na podstawie dostarczonej instrukcji (rekomendowane — hasło pozostaje wyłącznie pod Twoją kontrolą i nigdy nie przechodzi przez czat/repozytorium)?
5. **Atrybut `SameSite` ciasteczka `refresh_token` w Swaggerze:** rzeczywisty kod (`refresh-token-cookie.ts`) oraz delta specka `add-jwt-auth` używają `SameSite=Strict` (nie `Lax`). Czy potwierdzasz pozostawienie `SameSite=Strict` i udokumentowanie dokładnie tego zachowania?
6. **Lokalizacja instrukcji DBeaver/MCP w repozytorium:** czy wolisz dedykowany dokument (np. `docs/dbeaver-mcp.md`) czy krótką sekcję w `README.md`?

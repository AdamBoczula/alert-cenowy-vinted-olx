# Database MCP (DBeaver Community) — Baseline Specification

## Domain

Read-only MCP server integration for DBeaver Community `26.3.0` (Flatpak) targeting local PostgreSQL `alert_cenowy`, safe `mcp_config.json` management with backups, and repository documentation without secrets.

## Requirements

### REQ-MCP-01: Wybór serwera MCP kompatybilnego z DBeaver Community `26.3.0` (Flatpak)
Ponieważ na stacji deweloperskiej zainstalowany jest **DBeaver Community `26.3.0`** w wersji **Flatpak** (`io.dbeaver.DBeaverCommunity`), a oficjalny wbudowany w DBeavera serwer MCP (Streamable HTTP na porcie `8976`) jest dostępny wyłącznie w płatnych edycjach **PRO** (Lite/Enterprise/Ultimate/Team), integracja musi wykorzystywać darmowy, zewnętrzny serwer MCP.
- Rekomendowanym rozwiązaniem (wymagającym potwierdzenia użytkownika w `proposal.md`) jest pakiet **`dbeaver-mcp-server` (`v1.3.0`)** uruchamiany przez `npx -y dbeaver-mcp-server`, który odczytuje definicje połączeń bezpośrednio z workspace DBeavera (`Flatpak`).
- Dopuszczalną alternatywą (jeśli użytkownik tak zdecyduje) jest bezpośredni serwer MCP *read-only* do PostgreSQL (np. `@bytebase/dbhub` `v2.9.0` lub `@modelcontextprotocol/server-postgres` `v0.6.2`).
- Nie wymagamy instalacji ani zakupu płatnej edycji DBeaver PRO.

#### Scenariusz: Brak zależności od płatnego portu `8976` DBeaver PRO
- **GIVEN** na hoście działa wyłącznie DBeaver Community `26.3.0` (Flatpak)
- **WHEN** konfigurowany i uruchamiany jest wybrany serwer MCP
- **THEN** nie wymaga on wbudowanego serwera HTTP DBeaver PRO na porcie `8976`
- **AND** działa poprawnie z workspace `/home/adam/.var/app/io.dbeaver.DBeaverCommunity/data/DBeaverData/workspace6` (w wariancie `dbeaver-mcp-server`)

---

### REQ-MCP-02: Bezpieczna modyfikacja globalnej konfiguracji MCP z kopią zapasową
Wpis nowego serwera MCP w globalnej konfiguracji Antigravity (`/home/adam/.gemini/config/mcp_config.json`) może zostać dodany **wyłącznie po akceptacji planu przez użytkownika (Faza 2)**.
- Przed każdą modyfikacją pliku `mcp_config.json` musi powstać kopia zapasowa z datą w nazwie (`mcp_config.json.bak-YYYY-MM-DD`).
- Modyfikacja dodaje wyłącznie nową pozycję dla serwera bazodanowego MCP — wszystkie wcześniej istniejące wpisy serwerów MCP i ich tokeny pozostają nietknięte.
- Narzędzia, logi, raporty i komunikaty nigdy nie wypisują zawartości tokenów/kluczy z innych wpisów w `mcp_config.json`.

#### Scenariusz: Wykonanie kopii zapasowej przed edycją `mcp_config.json`
- **GIVEN** użytkownik zaakceptował plan i wybrany serwer MCP w Fazie 2
- **WHEN** dokonywana jest aktualizacja `/home/adam/.gemini/config/mcp_config.json`
- **THEN** przed zmianą istnieje plik kopii zapasowej `mcp_config.json.bak-YYYY-MM-DD` z oryginalną zawartością
- **AND** plik `mcp_config.json` pozostaje poprawnym dokumentem JSON
- **AND** wszystkie wcześniej skonfigurowane serwery MCP pozostają bez zmian

---

### REQ-MCP-03: Konfiguracja `dbeaver-mcp-server` w trybie *read-only* z Node `v24.24.0`
W rekomendowanym wariancie (`dbeaver-mcp-server` `v1.3.0`) wpis w `mcp_config.json` musi zawierać:
- uruchomienie przez `npx -y dbeaver-mcp-server` (lub równoważną pełną ścieżkę do `npx` z NVM, aby działało niezależnie od systemowego `PATH`),
- zmienną `PATH` obejmującą `/home/adam/.nvm/versions/node/v24.24.0/bin`,
- zmienną **`DBEAVER_WORKSPACE`** ustawioną na `/home/adam/.var/app/io.dbeaver.DBeaverCommunity/data/DBeaverData/workspace6`,
- zmienną **`DBEAVER_READ_ONLY`** ustawioną na **`"true"`** (bezpieczny tryb tylko do odczytu).

#### Scenariusz: Poprawne uruchomienie serwera MCP poza interaktywną powłoką NVM
- **GIVEN** Antigravity uruchamia serwer MCP bez wczytania profilu powłoki NVM
- **WHEN** proces startuje z konfiguracji w `mcp_config.json`
- **THEN** znajduje środowisko Node `v24.24.0` oraz `npx` z katalogu `/home/adam/.nvm/versions/node/v24.24.0/bin`
- **AND** odczytuje definicje połączeń ze ścieżki Flatpak DBeavera
- **AND** pracuje w trybie tylko do odczytu (`DBEAVER_READ_ONLY=true`)

---

### REQ-MCP-04: Połączenie DBeaver Community z lokalnym PostgreSQL `alert_cenowy`
W obecnej konfiguracji `workspace6/General/.dbeaver/data-sources.json` istnieje wyłącznie przykładowe połączenie SQLite (`DBeaver Sample Database (SQLite)`). Aby MCP (w wariancie `dbeaver-mcp-server`) mogło odpytywać bazę projektu:
- W DBeaver Community musi zostać skonfigurowane połączenie PostgreSQL do lokalnego kontenera `alert-cenowy-postgres` (`127.0.0.1:5432`, baza `alert_cenowy`, użytkownik zgodnie z lokalnym `.env`).
- Hasło połączenia jest wprowadzane przez użytkownika lokalnie w DBeaverze (nie jest zapisywane w repozytorium Git ani w logach/dokumentacji).

#### Scenariusz: Wykrycie połączenia `alert_cenowy` obok przykładowego SQLite
- **GIVEN** kontener Docker `alert-cenowy-postgres` działa i ma status `healthy`
- **AND** użytkownik dodał połączenie PostgreSQL `alert_cenowy` w DBeaver Community
- **WHEN** serwer MCP pobiera listę dostępnych źródeł danych
- **THEN** widoczne jest połączenie do lokalnej bazy PostgreSQL `alert_cenowy` (i nie wymaga usunięcia przykładowego połączenia SQLite)

#### Scenariusz: Niedostępność bazy danych lub brak połączenia
- **GIVEN** połączenie `alert_cenowy` nie zostało jeszcze dodane w DBeaverze **lub** kontener PostgreSQL jest zatrzymany
- **WHEN** klient MCP próbuje pobrać listę tabel lub wykonać zapytanie
- **THEN** serwer MCP zwraca czytelny błąd bez zawieszania się i bez wycieku hasła / `DATABASE_URL`

---

### REQ-MCP-05: Weryfikacja odczytu schematu i tabel oraz blokada zapisu (*read-only*)
Po skonfigurowaniu połączenia `alert_cenowy` i serwera MCP należy zweryfikować:
- listowanie połączeń i schematu bazy `public`,
- odczyt definicji i podstawowy podgląd (`SELECT`) tabel domenowych **`User`**, **`Watcher`**, **`RefreshToken`** (obok technicznej tabeli migracji `_prisma_migrations`),
- odrzucenie operacji modyfikujących dane lub schemat (`INSERT`, `UPDATE`, `DELETE`, `DROP`, `ALTER`, `TRUNCATE`) przez tryb *read-only*.

#### Scenariusz: Odczyt schematu i tabel domenowych przez MCP
- **GIVEN** połączenie `alert_cenowy` jest aktywne i migracje Prisma są zastosowane
- **WHEN** klient MCP listuje tabele schematu `public` oraz wykonuje bezpieczne zapytanie odczytu (np. `SELECT COUNT(*) FROM "User"`)
- **THEN** zwracane są tabele `User`, `Watcher`, `RefreshToken` (oraz `_prisma_migrations` jeśli obecna)
- **AND** zapytanie `SELECT` zwraca poprawny wynik bez ujawniania wrażliwych pól (np. nie wypisujemy realnych wartości `passwordHash` / hashów tokenów w raportach)

#### Scenariusz: Blokada zapytań modyfikujących w trybie *read-only*
- **GIVEN** serwer MCP działa z `DBEAVER_READ_ONLY=true`
- **WHEN** klient MCP próbuje wykonać zapytanie `INSERT`, `UPDATE`, `DELETE` lub `DROP`
- **THEN** serwer MCP odrzuca operację i żadne dane ani struktura tabel nie ulegają zmianie

---

### REQ-MCP-06: Dokumentacja konfiguracji w repozytorium i higiena sekretów
Repozytorium musi zawierać zwięzłą, powtarzalną instrukcję (lokalizacja do potwierdzenia przez użytkownika w `proposal.md`) opisującą:
- dlaczego DBeaver Community wymaga zewnętrznego serwera MCP (brak funkcji PRO na porcie `8976`),
- jak dodać lokalne połączenie PostgreSQL `alert_cenowy` (`127.0.0.1:5432`) w DBeaver Community (Flatpak),
- jak skonfigurować i uruchomić wybrany serwer MCP w trybie *read-only* ze ścieżką Flatpak i Node `v24.24.0`,
- przypomnienie o kopii zapasowej `mcp_config.json.bak-YYYY-MM-DD` przed edycją konfiguracji globalnej,
- jak zweryfikować odczyt tabel `User`, `Watcher`, `RefreshToken`.

Instrukcja oraz repozytorium Git **nie mogą** zawierać żadnych prawdziwych haseł, tokenów API ani rzeczywistych poświadczeń (wyłącznie placeholdery).

#### Scenariusz: Brak sekretów w instrukcji i repozytorium
- **GIVEN** dokumentacja konfiguracji DBeaver/MCP została dodana do repozytorium
- **WHEN** przeglądana jest jej treść
- **THEN** nie zawiera ona żadnego hasła z `.env`, żadnego tokena z `mcp_config.json` ani pełnego `DATABASE_URL` z prawdziwymi poświadczeniami

---

### REQ-MCP-07: Brak wpływu na aplikację `@alert-cenowy/api` i `npm run guardrails`
Konfiguracja DBeavera i MCP jest narzędziem deweloperskim działającym poza procesem aplikacji.
- Nie może wprowadzać żadnych zależności produkcyjnych do `package.json` w `apps/api/` ani `packages/shared/`.
- Nie może wymagać działającego DBeavera ani aktywnego połączenia MCP do przejścia `npm run guardrails` (lint, format, audit, build, UT, API E2E).

#### Scenariusz: Bramka jakości niezależna od DBeavera i MCP
- **GIVEN** DBeaver Community jest zamknięty
- **WHEN** uruchamiane jest `npm run guardrails`
- **THEN** proces przebiega identycznie jak przed zmianą i nie zależy od dostępności serwera MCP

# Integracja MCP z DBeaver Community (Flatpak) — Alert Cenowy

Instrukcja konfiguracji bezpiecznego dostępu **tylko do odczytu (`read-only`)** do lokalnej bazy PostgreSQL `alert_cenowy` poprzez protokół MCP (Model Context Protocol) w narzędziu Antigravity.

> **Bezpieczeństwo sekretów:** Ten dokument zawiera wyłącznie placeholdery. Nigdy nie wpisuj prawdziwych haseł, sekretów JWT, tokenów MCP ani pełnego `DATABASE_URL` do repozytorium Git, logów ani czatu.

---

## 1. Dlaczego zewnętrzny serwer MCP? (DBeaver Community vs PRO)

Na stacji deweloperskiej zainstalowany jest **DBeaver Community `26.3.0`** w wersji **Flatpak** (`io.dbeaver.DBeaverCommunity`).

- **DBeaver PRO** (Lite / Enterprise / Ultimate / Team) udostępnia wbudowany serwer MCP po Streamable HTTP (domyślnie port `8976`).
- **DBeaver Community** nie zawiera wbudowanego serwera MCP — nie otwiera portu `8976` i nie wymaga zakupu płatnej licencji.

Zamiast tego wykorzystujemy darmowy, zewnętrzny serwer MCP **`dbeaver-mcp-server@1.3.0`** (transport `stdio`), uruchamiany lokalnie przez `npx`. Serwer odczytuje definicje połączeń bezpośrednio z workspace DBeavera (Flatpak):

```text
/home/adam/.var/app/io.dbeaver.DBeaverCommunity/data/DBeaverData/workspace6
```

Dzięki temu:
- nie ma duplikacji połączeń ani haseł w `mcp_config.json`,
- poświadczenia są zarządzane wyłącznie przez użytkownika lokalnie w DBeaverze,
- aplikacja `@alert-cenowy/api`, `packages/shared` oraz bramka `npm run guardrails` pozostają całkowicie niezależne od DBeavera i MCP.

---

## 2. Ręczne dodanie połączenia PostgreSQL `alert_cenowy` w DBeaverze

1. Upewnij się, że lokalny kontener PostgreSQL działa:
   ```bash
   npm run db:up
   ```
2. Otwórz **DBeaver Community** (Flatpak).
3. Dodaj nowe połączenie (**Database → New Database Connection → PostgreSQL**), zostawiając istniejące przykładowe połączenie `DBeaver Sample Database (SQLite)` bez zmian:
   - **Connection name:** `alert_cenowy`
   - **Host:** `127.0.0.1`
   - **Port:** `5432`
   - **Database:** `alert_cenowy`
   - **Username:** wartość `POSTGRES_USER` z lokalnego pliku `.env` (domyślnie placeholder: `<POSTGRES_USER>`)
   - **Password:** wartość `POSTGRES_PASSWORD` z lokalnego pliku `.env` (wpisz ręcznie w GUI DBeavera)
   - **Save password locally:** zaznaczone (wymagane, aby zewnętrzny serwer MCP mógł nawiązać połączenie)
4. *(Opcjonalne utwardzenie)* W ustawieniach połączenia (**Connection details → Initialization** lub zakładka **General**) zaznacz **Read-only connection** jako dodatkową warstwę ochrony (*defense in depth*) obok flagi `DBEAVER_READ_ONLY=true`.
5. Kliknij **Test Connection**, a następnie **Finish**. Definicja połączenia zostanie zapisana w:
   ```text
   /home/adam/.var/app/io.dbeaver.DBeaverCommunity/data/DBeaverData/workspace6/General/.dbeaver/data-sources.json
   ```

---

## 3. Kopia zapasowa i konfiguracja `mcp_config.json`

Globalny plik konfiguracji MCP Antigravity znajduje się w:

```text
/home/adam/.gemini/config/mcp_config.json
```

### 3.1. Obowiązkowy backup przed edycją

Zawsze wykonuj kopię zapasową z datą przed jakąkolwiek modyfikacją:

```bash
cp /home/adam/.gemini/config/mcp_config.json "/home/adam/.gemini/config/mcp_config.json.bak-$(date +%F)"
```

### 3.2. Wpis serwera `dbeaver` (tryb *read-only*)

Dopisz wyłącznie nowy klucz `dbeaver` wewnątrz sekcji `mcpServers`, pozostawiając wszystkie istniejące wpisy i ich tokeny bez zmian:

```json
{
  "mcpServers": {
    "dbeaver": {
      "command": "/home/adam/.nvm/versions/node/v24.24.0/bin/npx",
      "args": ["-y", "dbeaver-mcp-server@1.3.0"],
      "env": {
        "PATH": "/home/adam/.nvm/versions/node/v24.24.0/bin:/usr/local/bin:/usr/bin:/bin",
        "DBEAVER_WORKSPACE": "/home/adam/.var/app/io.dbeaver.DBeaverCommunity/data/DBeaverData/workspace6",
        "DBEAVER_READ_ONLY": "true"
      }
    }
  }
}
```

*(W przykładzie pominięto pozostałe istniejące serwery z `mcp_config.json` — nie usuwaj ich podczas edycji!)*

Znaczenie kluczowych ustawień:
- `command` + `env.PATH`: pełna ścieżka do `npx` i Node `v24.24.0` w NVM gwarantuje poprawne uruchomienie z GUI Antigravity nawet bez załadowanego profilu powłoki.
- `dbeaver-mcp-server@1.3.0`: przypięta wersja dla powtarzalności i bezpieczeństwa łańcucha dostaw.
- `DBEAVER_WORKSPACE`: wskazuje na faktyczny katalog `workspace6` instalacji Flatpak.
- `DBEAVER_READ_ONLY`: `"true"` wymusza tryb tylko do odczytu i blokuje operacje `INSERT`, `UPDATE`, `DELETE`, `DROP`, `ALTER` oraz `TRUNCATE`.

Po zapisaniu sprawdź poprawność składni JSON (bez wypisywania zawartości pliku i tokenów):

```bash
/home/adam/.nvm/versions/node/v24.24.0/bin/node -e "JSON.parse(require('fs').readFileSync('/home/adam/.gemini/config/mcp_config.json', 'utf8')); console.log('OK')"
```

Następnie przeładuj listę serwerów MCP (lub zrestartuj Antigravity).

---

## 4. Nazwy tabel PostgreSQL i weryfikacja działania

### 4.1. Mapowanie modeli Prisma (`@@map`) na fizyczne tabele

W `apps/api/prisma/schema.prisma` modele Prisma mają inne nazwy niż fizyczne tabele w schemacie `public` PostgreSQL. W surowych zapytaniach SQL przez MCP używaj **nazw fizycznych**:

| Model Prisma | Fizyczna tabela PostgreSQL (`public`) | Przeznaczenie |
| --- | --- | --- |
| `User` | `users` | Konta użytkowników (`password_hash` — nigdy nie wypisuj wartości) |
| `Watcher` | `watchers` | Alerty / obserwacje ofert OLX i Vinted |
| `RefreshToken` | `refresh_tokens` | Hashe tokenów odświeżania i rotacja sesji (`token_hash` — nigdy nie wypisuj) |
| *(techniczna)* | `_prisma_migrations` | Historia migracji Prisma |

*(Dodatkowo w schemacie występuje typ wyliczeniowy PostgreSQL `marketplace_platform` odpowiadający enumowi `MarketplacePlatform`.)*

### 4.2. Lista kontrolna weryfikacji MCP

1. **Listowanie połączeń:** potwierdź, że widoczne jest połączenie `alert_cenowy` (obok `DBeaver Sample Database (SQLite)`), bez błędów portu `8976`.
2. **Listowanie tabel schematu `public`:** potwierdź obecność tabel `users`, `watchers`, `refresh_tokens` oraz `_prisma_migrations`.
3. **Bezpieczne zapytania odczytu (`SELECT`):**
   ```sql
   SELECT COUNT(*) FROM "users";
   SELECT COUNT(*) FROM "watchers";
   SELECT COUNT(*) FROM "refresh_tokens";
   ```
   *(Nie wykonuj `SELECT *` w raportach ani logach — unikaj wypisywania `password_hash`, `token_hash` oraz rzeczywistych adresów e-mail.)*
4. **Test blokady zapisu (*read-only*):** uruchom bezpieczną próbę operacji modyfikującej, np.:
   ```sql
   DELETE FROM "watchers" WHERE 1 = 0;
   ```
   lub próbę `CREATE TABLE _mcp_readonly_test (id INT);` — serwer MCP z `DBEAVER_READ_ONLY=true` **musi odrzucić** zapytanie bez żadnych zmian w danych ani schemacie.

---

## 5. Troubleshooting

- **`npx: command not found` przy starcie MCP z Antigravity:** aplikacja GUI nie dziedziczy `PATH` z NVM. Upewnij się, że `command` wskazuje na `/home/adam/.nvm/versions/node/v24.24.0/bin/npx`, a `env.PATH` zawiera `/home/adam/.nvm/versions/node/v24.24.0/bin`.
- **Brak połączenia `alert_cenowy` (widoczny tylko SQLite):** sprawdź, czy połączenie zostało zapisane w GUI DBeavera (Flatpak) i istnieje w `workspace6/General/.dbeaver/data-sources.json`.
- **Błąd połączenia TCP (`ECONNREFUSED 127.0.0.1:5432`):** upewnij się, że kontener `alert-cenowy-postgres` działa (`docker compose ps` lub `npm run db:up`).
- **Nieprawidłowa ścieżka lub uprawnienia Flatpak:** zweryfikuj, że katalog `/home/adam/.var/app/io.dbeaver.DBeaverCommunity/data/DBeaverData/workspace6` istnieje i jest czytelny dla bieżącego użytkownika. (Uwaga: natywny pakiet `.deb` lub `snap` używałby innej ścieżki workspace.)
- **Nowy serwer `dbeaver` nie pojawia się na liście narzędzi MCP:** po edycji `mcp_config.json` przeładuj konfigurację MCP lub zrestartuj Antigravity.
- **Problem z odszyfrowaniem hasła z `credentials-config.json` w DBeaver `26.3.0`:** patrz sekcja 6 poniżej (alternatywa `@bytebase/dbhub`).

---

## 6. Alternatywa: `@bytebase/dbhub` (`v2.9.0`, tryb *read-only*)

Jeśli okaże się, że `dbeaver-mcp-server@1.3.0` nie radzi sobie z formatem lub szyfrowaniem pliku `credentials-config.json` w DBeaver `26.3.0`, alternatywą jest bezpośredni serwer MCP **`@bytebase/dbhub@2.9.0`** łączący się bezpośrednio do PostgreSQL w trybie *read-only*.

Zalecane zasady bezpieczeństwa przy ewentualnym przejściu na `@bytebase/dbhub`:
- utwórz w PostgreSQL dedykowaną rolę tylko do odczytu (uprawnienia wyłącznie `USAGE` na schemacie `public` i `SELECT` na tabelach),
- uruchom serwer z wymuszonym trybem read-only,
- nigdy nie umieszczaj rzeczywistych haseł ani DSN z hasłem w repozytorium Git.

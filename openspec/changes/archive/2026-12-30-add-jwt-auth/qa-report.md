# Raport QA: Autentykacja — logowanie i tokeny JWT (`add-jwt-auth`)

- **Data:** 2026-12-29
- **Środowisko:** Linux Mint, Node `v24.24.0`, npm `11.21.3`, PostgreSQL w kontenerze `alert-cenowy-postgres` (`127.0.0.1:5432`, healthy), Chromium (Playwright)
- **Tymczasowy adres API na czas QA:** `http://127.0.0.1:3005` (`node apps/api/dist/main.js`, uruchomiony wyłącznie z testowymi zmiennymi środowiskowymi w procesie; lokalny `.env` pozostał niezmodyfikowany, serwer został zatrzymany po testach)
- **Zakres:** zadania `T-5.1`–`T-5.5` z [tasks.md](./tasks.md) (delta spec: [specs/auth/spec.md](./specs/auth/spec.md), [specs/database/spec.md](./specs/database/spec.md))
- **Werdykt końcowy QA:** **`PASS`**

---

## Tabela pokrycia scenariuszy

| ID / Wymaganie | Scenariusz | Werdykt | Dowód | Uwagi |
| --- | --- | --- | --- | --- |
| `T-5.1` / `REQ-DB-05` | Idempotentność `npm run prisma:migrate:deploy` oraz kompletność tabel schematu `public` | **PASS** | [01-migrate-and-fail-fast.txt](./test-evidence/01-migrate-and-fail-fast.txt), [03-db-and-logs-check.txt](./test-evidence/03-db-and-logs-check.txt) | 2 uruchomienia zwróciły `No pending migrations to apply` (`exit 0`). W `public` istnieją wyłącznie `_prisma_migrations`, `refresh_tokens`, `users`, `watchers` (brak `Listing`/`PriceHistory`). |
| `T-5.1` / `REQ-AUTH-04`, `REQ-AUTH-08` | Fail-fast startu API bez `JWT_ACCESS_SECRET`/`JWT_REFRESH_SECRET`, z błędnym `AUTH_COOKIE_SECURE=maybe`, z `CORS_ORIGIN=*` oraz z identycznymi sekretami JWT | **PASS** | [01-migrate-and-fail-fast.txt](./test-evidence/01-migrate-and-fail-fast.txt) | Wszystkie 4 przypadki zakończyły się kodem `1` z czytelnym komunikatem `Error: ...`; zero wycieku wartości sekretów w wyjściu. |
| `T-5.2` / `REQ-AUTH-01`, `REQ-AUTH-04`, `REQ-AUTH-08` | `POST /api/auth/register` z normalizacją e-maila (`trim` + `toLowerCase`) i rejestracją drugiego konta z tym samym hasłem | **PASS** | [02-curl-auth-flow.txt](./test-evidence/02-curl-auth-flow.txt) | HTTP `201`, brak `refreshToken` i `passwordHash` w JSON body, `Set-Cookie: refresh_token=...; Max-Age=604799; Path=/api/auth; Expires=...; HttpOnly; SameSite=Strict` (bez `Secure` przy `AUTH_COOKIE_SECURE=false`). `access` (`HS256`, TTL `900s`) i `refresh` (`HS256`, TTL `604800s`) zawierają `sub`, `type`, `jti`, `iat`, `exp`. |
| `T-5.2` / `REQ-AUTH-07` | `GET /api/auth/me` z poprawnym Bearer, bez nagłówka `Authorization` oraz z `refreshToken` jako Bearer | **PASS** | [02-curl-auth-flow.txt](./test-evidence/02-curl-auth-flow.txt), [auth-me-401.png](./test-evidence/auth-me-401.png) | Poprawny Bearer: `200` z `{ id, email, createdAt }` (brak `passwordHash`). Brak nagłówka i `refreshToken` jako Bearer: `401 Unauthorized`. |
| `T-5.2` / `REQ-AUTH-03` | `POST /api/auth/login` (druga sesja `B` — wielosesyjność) | **PASS** | [02-curl-auth-flow.txt](./test-evidence/02-curl-auth-flow.txt) | HTTP `200`, brak `refreshToken` w JSON, nowe ciasteczko `refresh_token` różne od sesji `A`. |
| `T-5.2` / `REQ-AUTH-05` | `POST /api/auth/refresh` bez JSON body (rotacja sesji `A`) oraz ignorowanie `refreshToken` w JSON body przy braku ciasteczka | **PASS** | [02-curl-auth-flow.txt](./test-evidence/02-curl-auth-flow.txt) | Rotacja: `200`, nowe ciasteczko różne od poprzedniego. Żądanie bez ciasteczka z `refreshToken` w body: `401` + czyszczące `Set-Cookie`. |
| `T-5.2` / `REQ-AUTH-05` | *Reuse detection*: ponowne użycie starego ciasteczka sesji `A` | **PASS** | [02-curl-auth-flow.txt](./test-evidence/02-curl-auth-flow.txt), [03-db-and-logs-check.txt](./test-evidence/03-db-and-logs-check.txt) | Stary token `A`: `401` + czyszczące `Set-Cookie` (bez `Max-Age`, `Expires=Thu, 01 Jan 1970 00:00:00 GMT`). Zarówno nowy token `A`, jak i sesja `B` zwróciły później `401` + czyszczące `Set-Cookie`. |
| `T-5.2` / `REQ-AUTH-06` | Ponowne logowanie (`C`) -> `POST /api/auth/logout` -> `POST /api/auth/refresh` | **PASS** | [02-curl-auth-flow.txt](./test-evidence/02-curl-auth-flow.txt) | `logout`: `204 No Content`, puste body, czyszczące `Set-Cookie`. Kolejny `refresh`: `401` + czyszczące `Set-Cookie`. |
| `T-5.2` / `REQ-AUTH-01`, `REQ-AUTH-03` | Scenariusze negatywne: nieznane pole (`role`), słabe hasło (`short7`), duplikat e-maila (wielkie litery + spacje), ochrona przed *user enumeration* | **PASS** | [02-curl-auth-flow.txt](./test-evidence/02-curl-auth-flow.txt) | `role` -> `400`, `short7` -> `400`, duplikat -> `409`. Złe hasło i nieistniejący e-mail przy logowaniu zwróciły identyczny status `401` i identyczne JSON body (`{"message":"Invalid email or password","error":"Unauthorized","statusCode":401}`), bez `Set-Cookie`. |
| `T-5.2` / `REQ-AUTH-08` | Nagłówki CORS dla dozwolonego origina (`http://localhost:5173`) oraz niedozwolonego (`https://evil.example.com`) | **PASS** | [02-curl-auth-flow.txt](./test-evidence/02-curl-auth-flow.txt) | Dla `http://localhost:5173` (`OPTIONS` preflight i `POST /api/auth/refresh`): `Access-Control-Allow-Origin: http://localhost:5173` oraz `Access-Control-Allow-Credentials: true`. Dla `https://evil.example.com`: brak nagłówka `Access-Control-Allow-Origin`. |
| `T-5.3` / `REQ-AUTH-02`, `REQ-DB-07` | Integralność haseł (`argon2id` + unikalna sól) oraz refresh tokenów (SHA-256 hex, `replaced_by_id`, `revoked_at`) w PostgreSQL | **PASS** | [03-db-and-logs-check.txt](./test-evidence/03-db-and-logs-check.txt) | `users.password_hash` zaczyna się od `$argon2id$` (długość 97) i różni się między dwoma kontami z identycznym hasłem. Każdy `refresh_tokens.token_hash` ma 64 znaki hex (`is_sha256_hex = t`). Po rotacji `replaced_by_id` wskazuje na nowy token, po *reuse detection* wszystkie 3 tokeny użytkownika mają `revoked_at != null`, po `logout` token `C` ma `revoked_at != null` i `replaced_by_id IS NULL`. |
| `T-5.3` / `REQ-AUTH-08` | Audyt logów procesu API oraz dokumentacji `.env.example` / `.gitignore` | **PASS** | [03-db-and-logs-check.txt](./test-evidence/03-db-and-logs-check.txt) | 0 trafień w logu API dla: hasła, `passwordHash`, surowych JWT (`eyJ`), `Authorization`, `Cookie:`, `Set-Cookie:` oraz sekretów JWT. Ostrzeżenie `[AuthService] Refresh token reuse detected; all active user sessions revoked` nie ujawnia danych użytkownika ani tokenów. `.env` jest ignorowany przez `.gitignore:14`. |
| `T-5.4` / `REQ-AUTH-09` | Brak regresji publicznych endpointów `/api/health` i `/api/health/ready` w przeglądarce Chromium + sprzątanie kont QA | **PASS** | [health.png](./test-evidence/health.png), [health-ready.png](./test-evidence/health-ready.png), [04-health-check.txt](./test-evidence/04-health-check.txt) | Oba endpointy zwróciły `200 OK` bez nagłówka `Authorization` (`/api/health/ready` zwraca `"database":"up"`). Usunięto 2 konta testowe `qa-%@example.local` (kaskada usunęła ich `refresh_tokens`), pozostało `0` kont QA; wcześniejszy rekord `e2e-auth-*` nie był ruszany. |
| `T-5.5` / `REQ-AUTH-01`..`09`, `REQ-DB-05`, `07` | Zapis zanonimizowanych dowodów i raportu QA | **PASS** | `openspec/changes/add-jwt-auth/test-evidence/` | Automatyczny skan `grep` potwierdził brak surowych JWT, haseł, sekretów i surowych wartości ciasteczek w `test-evidence/`. |

---

## Wykryte defekty i obserwacje

- **Defekty blokujące / funkcjonalne:** brak.
- **Błędy konsoli / sieci / wycieków:** brak.
- **Obserwacja informacyjna (nieblokująca):** na odpowiedzi preflight `OPTIONS` dla niedozwolonego origina (`https://evil.example.com`) standardowe middleware `cors` w Express nie wysyła nagłówka `Access-Control-Allow-Origin` (zgodnie z `REQ-AUTH-08` przeglądarka odrzuca żądanie cross-origin), natomiast nadal dołącza `Access-Control-Allow-Credentials: true`. Jest to domyślne, bezpieczne zachowanie biblioteki `cors` — specyfikacja i bezpieczeństwo przeglądarkowe są w pełni zachowane.
- **Uwaga środowiskowa:** lokalny plik `.env` użytkownika nie został zmodyfikowany (nadal nie zawiera zmiennych JWT — przed ręcznym uruchomieniem `npm run dev:api` użytkownik powinien skopiować nowe klucze z `.env.example` i ustawić własne sekrety `>= 32` znaków).

---

## Zestawienie dowodów (`test-evidence/`)

- [01-migrate-and-fail-fast.txt](./test-evidence/01-migrate-and-fail-fast.txt) — idempotentność `prisma:migrate:deploy` oraz 4 testy fail-fast ze sprawdzeniem braku wycieku sekretów.
- [02-curl-auth-flow.txt](./test-evidence/02-curl-auth-flow.txt) — zanonimizowany zapis pełnego przepływu `curl` (`register`, `me`, `login`, `refresh`, ignorowanie body, *reuse detection*, `logout`, przypadki `400`/`409`/`401`, CORS).
- [03-db-and-logs-check.txt](./test-evidence/03-db-and-logs-check.txt) — zrzuty stanu `users` (`$argon2id$`), `refresh_tokens` (SHA-256 hex, `replaced_by_id`, `revoked_at`), audyt logów API, sprawdzenie tabel schematu `public` i wynik sprzątania.
- [04-health-check.txt](./test-evidence/04-health-check.txt) — nagłówki i odpowiedzi `GET /api/health` i `GET /api/health/ready`.
- [health.png](./test-evidence/health.png) — zrzut ekranu z przeglądarki Chromium dla `GET /api/health` (`200`).
- [health-ready.png](./test-evidence/health-ready.png) — zrzut ekranu z przeglądarki Chromium dla `GET /api/health/ready` (`200`, `database: "up"`).
- [auth-me-401.png](./test-evidence/auth-me-401.png) — zrzut ekranu z przeglądarki Chromium dla `GET /api/auth/me` bez tokena (`401`).

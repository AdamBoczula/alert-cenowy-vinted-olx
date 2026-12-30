# Proposal: Autentykacja — logowanie i tokeny JWT (`add-jwt-auth`)

## Problem i cel biznesowy

Etap 3 dostarczył warstwę bazy danych (PostgreSQL + Prisma `7.10.1`) wraz z modelami `User` i `Watcher`. Aby przejść do Etapu 5 (zarządzanie alertami `Watchers` izolowanymi per użytkownik), aplikacja **Alert Cenowy (OLX & Vinted)** musi najpierw umożliwić bezpieczne zakładanie kont, logowanie oraz jednoznaczną identyfikację zalogowanego użytkownika w każdym chronionym żądaniu API.

Zgodnie z **Etapem 4** w [ROADMAP.md](../../../ROADMAP.md) celem tej zmiany jest wdrożenie kompletnego, bezpiecznego mechanizmu autentykacji opartego na tokenach JWT (access + refresh) w architekturze modularnego monolitu NestJS, przygotowującego reużywalny `AuthGuard` i dekorator `@CurrentUser()` dla kolejnych etapów.

## Zakres zmian

### In scope
- Rejestracja nowego użytkownika (`POST /api/auth/register`) z normalizacją adresu e-mail, walidacją hasła (polityka NIST: `8..128` znaków) i ochroną przed duplikatami; rejestracja od razu loguje użytkownika (`201 Created`, `{ user, accessToken }` + ciasteczko `HttpOnly`).
- Logowanie użytkownika (`POST /api/auth/login`) z ochroną przed *user enumeration* (generyczny błąd `401 Unauthorized`) w modelu wielosesyjności.
- Bezpieczne hashowanie haseł z indywidualną solą kryptograficzną za pomocą `argon2` (`argon2id`).
- Wydawanie i weryfikacja dwóch rozróżnialnych tokenów JWT: krótkotrwałego `accessToken` (`15m`, przekazywanego w JSON body i nagłówku `Authorization: Bearer`) oraz długotrwałego `refreshToken` (`7d`).
- Transport `refreshToken` wyłącznie przez ciasteczko `HttpOnly` (nazwa `refresh_token`, `Path=/api/auth`, `SameSite=Strict`, konfigurowalne `Secure` przez `AUTH_COOKIE_SECURE`) — **brak** `refreshToken` w JSON body (ani w żądaniach, ani w odpowiedziach).
- Podstawowa konfiguracja **CORS z `credentials: true`** i jawnie dozwolonym originem (`CORS_ORIGIN`, bez `origin: '*'`) pod nadchodzący frontend `apps/web/`.
- Przechowywanie wyłącznie hashy aktywnych i historycznych refresh tokenów w bazie danych (model `RefreshToken` powiązany z `User` przez `onDelete: Cascade`).
- Odświeżanie tokenów z rotacją (`POST /api/auth/refresh`) na podstawie ciasteczka `refresh_token` oraz wykrywanie ponownego użycia zrotowanego tokena (*reuse detection*).
- Wylogowanie / unieważnienie bieżącej sesji (`POST /api/auth/logout`) na podstawie ciasteczka `refresh_token` z wyczyszczeniem ciasteczka.
- Reużywalny `AuthGuard` (weryfikujący nagłówek `Authorization: Bearer <accessToken>` oraz istnienie użytkownika w bazie) i własny dekorator parametru `@CurrentUser()`.
- Chroniony endpoint `GET /api/auth/me` potwierdzający działanie `AuthGuard` i `@CurrentUser()`.
- Zabezpieczenie odpowiedzi i logów przed wyciekiem `passwordHash`, haseł w postaci jawnej, tokenów, nagłówków `Authorization`, `Cookie`, `Set-Cookie` oraz sekretów JWT.
- Uzupełnienie `.env.example` o nieprodukcyjne placeholdery konfiguracji JWT, `AUTH_COOKIE_SECURE` i `CORS_ORIGIN` (prawdziwy `.env` pozostaje ignorowany przez Git).
- Aktualizacja migracji bazy danych i wymagań bazowych dla schematu (dodanie modelu `RefreshToken`).

### Out of scope
- Aplikacja frontendowa (`apps/web/`) i formularze logowania/rejestracji w UI.
- Resetowanie hasła oraz wysyłka wiadomości e-mail.
- Weryfikacja adresu e-mail (potwierdzenie konta linkiem).
- Logowanie zewnętrzne (OAuth / SSO, np. Google, Apple).
- System ról i uprawnień (RBAC) — wszyscy użytkownicy mają ten sam poziom uprawnień.
- Endpointy CRUD dla `Watchers` (Etap 5 — wykorzystają one jednak `AuthGuard` i `@CurrentUser()` z tego etapu).
- Uwierzytelnianie dwuskładnikowe (2FA / MFA) oraz panel zarządzania wszystkimi aktywnymi urządzeniami z listy sesji.
- Globalny rate-limiting / WAF na poziomie infrastruktury (może zostać dodany osobno w kolejnych etapach lub przy wdrożeniu).

## Wpływ na użytkowników, bezpieczeństwo i dane

- **Izolacja danych per użytkownik (multi-tenant):** token `accessToken` jednoznacznie identyfikuje właściciela żądania (`sub`), a `AuthGuard` weryfikuje istnienie konta w bazie i przekazuje bezpieczny obiekt użytkownika przez `@CurrentUser()`. Stanowi to fundament izolacji danych w Etapie 5.
- **Bezpieczeństwo haseł i tokenów:**
  - Hasła są przechowywane wyłącznie w postaci nieodwracalnego hasha `argon2` (`argon2id`) z indywidualną solą.
  - Refresh tokeny są przechowywane w bazie wyłącznie jako hash (wyciek tabeli nie pozwala na przejęcie sesji) i przesyłane wyłącznie w ciasteczku `HttpOnly` (`refresh_token`, `Path=/api/auth`, `SameSite=Strict`, konfigurowalne `Secure`), bez umieszczania w JSON body — ogranicza to ryzyko kradzieży przez XSS oraz zawęża powierzchnię CSRF.
  - Tokeny `access` (`15m`) i `refresh` (`7d`) mają rozróżnialny typ i osobne sekrety podpisywania — nie mogą być używane zamiennie.
  - Rotacja refresh tokenów i wykrywanie ponownego użycia zrotowanego tokena ograniczają skutki ewentualnej kradzieży tokena.
  - CORS jest konfigurowany z `credentials: true` oraz jawnie dozwolonym originem (`CORS_ORIGIN`, bez `origin: '*'`).
- **Ochrona przed wyciekiem informacji:**
  - Brak *user enumeration* przy logowaniu (ten sam status `401` i identyczny komunikat dla nieistniejącego e-maila i błędnego hasła).
  - Brak `passwordHash`, haseł, `refreshToken` w JSON body, hashów tokenów, nagłówków `Authorization`/`Cookie`/`Set-Cookie` i sekretów JWT w odpowiedziach HTTP, logach i repozytorium.
  - Brak domyślnych, zakodowanych na stałe sekretów JWT w kodzie (fail-fast przy braku konfiguracji).
- **Bezpieczeństwo danych i spójność bazy:** usunięcie użytkownika kaskadowo usuwa jego rekordy `RefreshToken` (obok istniejącego już kaskadowego usuwania `Watcher`), bez wpływu na dane innych użytkowników.
- **Zewnętrzne serwisy / anty-boty:** zmiana nie komunikuje się z OLX ani Vinted (brak kwestii CAPTCHA/blokad).
- **Kompatybilność wsteczna:** publiczne endpointy `GET /api/health` oraz `GET /api/health/ready` pozostają bez zmian i nie wymagają uwierzytelnienia.

## Dotknięte domeny

- `specs/auth/` — nowa domena obejmująca rejestrację, hashowanie haseł, logowanie, wydawanie/rotację/unieważnianie tokenów JWT przez ciasteczko `HttpOnly`, `AuthGuard`, `@CurrentUser()`, `GET /api/auth/me` oraz wymogi bezpieczeństwa odpowiedzi, logów, CORS i konfiguracji.
- `specs/database/` — rozszerzenie schematu o model `RefreshToken` (`ADDED: REQ-DB-07`) oraz aktualizacja zakresu tabel weryfikowanych przez `REQ-DB-05` (`MODIFIED`).

## Zatwierdzone decyzje użytkownika

1. **Transport `refreshToken`:** **ciasteczko `HttpOnly`** (nazwa `refresh_token`, `Path=/api/auth`, `SameSite=Strict`, konfigurowalne `Secure` przez `AUTH_COOKIE_SECURE`), **brak** `refreshToken` w JSON body (ani w żądaniach, ani w odpowiedziach). Dodatkowo podstawowa konfiguracja **CORS z `credentials: true`** i jawnie dozwolonym originem (`CORS_ORIGIN`) pod nadchodzący frontend `apps/web/`.
2. **Polityka siły hasła:** podejście NIST — od `8` do `128` znaków (bez wymuszania arbitralnych znaków specjalnych).
3. **Model sesji:** **wielosesyjność** — użytkownik może być zalogowany jednocześnie na kilku urządzeniach, a wylogowanie unieważnia wyłącznie bieżącą sesję (ciasteczko `refresh_token`).
4. **Rejestracja od razu loguje:** `POST /api/auth/register` zwraca `201 Created` z `{ user, accessToken }` i ustawia ciasteczko `HttpOnly` (`refresh_token`).
5. **TTL i algorytm:** `accessToken` ważny `15m`, `refreshToken` ważny `7d`; hashowanie haseł algorytmem `argon2` (`argon2id`).

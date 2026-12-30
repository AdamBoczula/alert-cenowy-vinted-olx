# Review History — `add-jwt-auth`

## Cykl review 1/3 — **`APPROVED`**

- **Data:** 2026-12-29
- **Recenzent:** `code-reviewer` (read-only)
- **Zakres:** `proposal.md`, `specs/auth/spec.md`, `specs/database/spec.md`, `design.md`, `tasks.md`, `qa-report.md`, `test-evidence/`, `git diff` oraz nowe pliki w `packages/shared/src/`, `apps/api/src/`, `apps/api/prisma/`, `apps/api/test/`, `e2e/`, `playwright.config.ts`, `.env.example`.

### Podsumowanie
- **Uwagi `BLOCKER`:** 0
- **Uwagi `MAJOR`:** 0
- **Pytania `[QUESTION -> business-analyst]` / `[QUESTION -> architect]`:** brak
- **Zgodność z wymaganiami:** pełna zgodność z `REQ-AUTH-01..09`, `REQ-DB-05`, `REQ-DB-07` oraz wszystkimi 5 zatwierdzonymi decyzjami użytkownika (w tym `HttpOnly` cookie `refresh_token` i CORS z `credentials: true` bez `*`).
- **Ocena obserwacji QA nt. CORS (`Access-Control-Allow-Credentials: true` przy niedozwolonym originie):** `INFO` — standardowe zachowanie middleware `cors` przy braku nagłówka `Access-Control-Allow-Origin`; przeglądarka blokuje żądanie cross-origin.

### Uwagi z review — status po zastosowaniu

| Waga | Plik | Uwaga | Status |
| --- | --- | --- | --- |
| `MINOR` | `e2e/auth.spec.ts` | Test tworzy użytkownika `e2e-auth-<uuid>@example.local` w PostgreSQL bez czyszczenia w `afterEach`/`finally` | Zastosowane (`cleanupTestUser` w `finally` przez `pg` + `dotenv`; stare rekordy usunięte) |
| `MINOR` | `apps/api/src/modules/auth/auth.config.ts` | W `readJwtExpiresIn` dla formatu z jednostką warto dodatkowo sprawdzić `Number.isSafeInteger(amount)` | Zastosowane (`Number.isSafeInteger(amount)` + test jednostkowy w `auth.config.spec.ts`) |
| `INFO` | `apps/api/src/modules/auth/password.service.ts` | Resetowanie `dummyHashPromise = null` w `.catch(...)` na wypadek błędu pierwszego wywołania | Zastosowane (`.catch(...)` resetujący cache + test jednostkowy w `password.service.spec.ts`) |
| `INFO` | `apps/api/src/modules/auth/auth.config.ts` | Wielokrotne wywołanie `getAuthConfig(configService)` przy starcie (można później wstrzykiwać token DI `AUTH_CONFIG`) | Zastosowane (wyeksportowany `AUTH_CONFIG` z `AuthModule`, wstrzykiwany do `TokenService`, `AuthController` i pobierany w `configureApp` z fallbackiem) |
| `INFO` | `apps/api/src/modules/auth/utils/refresh-token-cookie.ts` | Defensywne `Object.hasOwn(cookies, REFRESH_TOKEN_COOKIE_NAME)` | Zastosowane (`Object.hasOwn` + test na odziedziczoną właściwość w `refresh-token-cookie.spec.ts`) |
| `INFO` | `apps/api/test/auth.e2e-spec.ts` | Dopisać asercję `not.toContain('cookie:')` w teście higieny logów | Zastosowane (`expect(lowerLogs).not.toContain('cookie:')`) |

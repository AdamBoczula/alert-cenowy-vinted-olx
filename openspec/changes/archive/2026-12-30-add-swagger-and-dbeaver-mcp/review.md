# Review History — `add-swagger-and-dbeaver-mcp`

## Cykl review 1/3 — **`APPROVED`**

- **Data:** 2026-12-29
- **Recenzent:** `code-reviewer` (read-only)
- **Zakres:** wyłącznie pliki zmiany `add-swagger-and-dbeaver-mcp` (`apps/api/package.json`, `swagger.config.ts`, `swagger.ts`, DTO, `health.controller.ts`, `auth.controller.ts`, `main.ts`, `.env.example`, `docs/dbeaver-mcp.md`, `playwright.config.ts`, `apps/api/test/swagger.e2e-spec.ts`, `e2e/swagger.spec.ts`, `qa-report.md`, `test-evidence/`). Niezacommitowana zmiana `add-jwt-auth` z Etapu 4 jest poza zakresem tego review.

### Podsumowanie
- **Uwagi `BLOCKER`:** 0
- **Uwagi `MAJOR`:** 0
- **Pytania `[QUESTION -> business-analyst]` / `[QUESTION -> architect]`:** brak
- **Zgodność z wymaganiami:** pełna zgodność z `REQ-DOCS-01..08` oraz `REQ-MCP-01..03, 06..07` (w tym `SameSite=Strict`, `HttpOnly`, `Path=/api/auth`, `Secure` wg `AUTH_COOKIE_SECURE`, brak `.addServer('/api')`, czysty `packages/shared/`, `SWAGGER_ENABLED` fail-fast, `DBEAVER_READ_ONLY=true`).
- **Status `REQ-MCP-04..05` (`T-2.4`, `T-2.5`):** `PENDING_USER_ACTION` — oczekują na ręczne dodanie połączenia `alert_cenowy` przez użytkownika w GUI DBeavera (nie jest defektem kodu i nie blokuje `npm run guardrails`).
- **Higiena `test-evidence/`:** OK (zrzut `05-swagger-me-200-authorized.png` zawiera wyłącznie jednorazowy token testowy z tymczasowej instancji QA `localhost:3105` dla usuniętego konta).

### Uwagi nieblokujące (opcjonalny follow-up)

| Waga | Plik | Uwaga | Status |
| --- | --- | --- | --- |
| `MINOR` | `apps/api/src/common/dto/api-error-response.dto.ts`, `health-response.dto.ts`, `health.controller.ts` | Mylące twardo wpisane przykłady błędów (`400` / `Invalid credentials` na `409`/`401`) oraz przykład `ok`/`up` na `503` w `ReadinessResponseDto` | Zastosowane (usunięto stałe przykłady z `ApiErrorResponseDto`; dodano kontekstowe `example` na odpowiedziach błędów `400`/`401`/`409` w `AuthController` i `503` w `HealthController` + asercje w `swagger.e2e-spec.ts`) |
| `MINOR` | `apps/api/src/modules/auth/auth.controller.ts`, `auth-response.dto.ts` | Niewyescapowane placeholdery `<jwt>`, `<ttlSeconds>`, `<accessToken>` są wycinane przez sanityzację HTML w Swagger UI — zalecane ujęcie w backticki | Zastosowane (ujęto wzorce nagłówków `Set-Cookie` oraz `Authorization: Bearer <accessToken>` w backticki + asercje w `swagger.e2e-spec.ts`) |
| `MINOR` | `apps/api/test/swagger.e2e-spec.ts` | Brak guarda `if (app)` w `afterAll` pierwszego bloku testów E2E | Zastosowane (`let app: INestApplication<App> | undefined`, `getApp()`, `if (app) { await app.close(); }` w `try`/`finally`) |
| `NIT` | `apps/api/src/swagger.spec.ts` | UT nie asertuje opcji przekazywanych do `SwaggerModule.setup` (pokryte przez E2E) | Otwarte (opcjonalne) |
| `NIT` | `openspec/changes/add-swagger-and-dbeaver-mcp/specs/database-mcp/spec.md` | W `REQ-MCP-05` użyto nazw modeli Prisma (`User`, `Watcher`, `RefreshToken`) zamiast fizycznych tabel `users`, `watchers`, `refresh_tokens` (mapowanie udokumentowane w `design.md` i `docs/dbeaver-mcp.md`) | Otwarte (do uwzględnienia przy archiwizacji) |
| `NIT` | `apps/api/src/swagger.config.ts` | Teoretyczny przypadek nie-string `NODE_ENV` traktowany jako nieprodukcja | Otwarte (opcjonalne) |

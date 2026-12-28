---
name: testing-and-guardrails
description: >-
  Zasady testowania (Jest unit w apps/api i packages/shared, Jest/Supertest API E2E, Playwright E2E)
  oraz uruchamiania bramki jakości npm run guardrails w monorepo Alert Cenowy.
---

# Testing & Guardrails

## Środowisko Node/npm

Node `v24.24.0` znajduje się w NVM. W powłoce bez załadowanego NVM użyj:

```bash
export PATH="/home/adam/.nvm/versions/node/v24.24.0/bin:$PATH"
```

## Poziomy testów w monorepo

1. **Testy jednostkowe (Jest):**
   - `packages/shared/src/*.spec.ts` — funkcje pomocnicze, walidatory, typy runtime.
   - `apps/api/src/**/*.spec.ts` — kontrolery, serwisy, parsery i adaptery z mockami zależności.
   - Uruchomienie: `npm run test:unit` (lub osobno `test:shared` / `test:api`), coverage: `npm run test:cov`.
2. **Testy API E2E (Jest + Supertest):**
   - `apps/api/test/*.e2e-spec.ts` — pełny kontener NestJS z prefiksem `/api`, weryfikacja statusów HTTP, walidacji DTO i kontraktów JSON.
   - Uruchomienie: `npm run test:e2e:api`.
3. **Testy Playwright E2E (Chromium):**
   - `e2e/*.spec.ts`, konfiguracja w `playwright.config.ts` (automatycznie startuje zbudowane API na porcie `3100`).
   - Uruchomienie: `npm run test:e2e:pw`.

## Pełna bramka jakości (`guardrails`)

Przed zatwierdzeniem jakiejkolwiek zmiany lub etapu musi przejść:

```bash
npm run guardrails
```

Skrypt kolejno sprawdza:
1. `npm run lint` (ESLint 9 flat config + `typescript-eslint` + `eslint-config-prettier`),
2. `npm run format:check` (Prettier),
3. `npm run audit` (`npm audit --audit-level=high && npm audit --omit=dev --audit-level=moderate` — blokuje podatności `high`/`critical` w całym drzewie oraz `moderate` w zależnościach produkcyjnych),
4. `npm run build` (`@alert-cenowy/shared` + `@alert-cenowy/api`),
5. `npm run test:unit` (Jest w `shared` i `api`),
6. `npm run test:e2e` (Jest/Supertest + Playwright Chromium).

## Zasady testowania modularnego monolitu

- Testy jednostkowe modułu nie powinny zależeć od prywatnych klas innego modułu — mockuj wyeksportowane serwisy/porty.
- W testach API i Playwright nigdy nie uderzaj na prawdziwe endpointy OLX/Vinted i nie obchodź CAPTCHA — używaj mocków / fixture'ów.
- W testach Playwright unikaj `waitForTimeout`; stosuj asercje `expect(...)` z auto-waitingiem.

## Planowane rozszerzenia guardrails

Docelowo w bramce mogą pojawić się dodatkowe kroki (odnotowane też w `openspec/config.yaml`): CodeRabbit (AI PR review) i walidacja schematu bazy danych (Prisma — od Etapu 3).

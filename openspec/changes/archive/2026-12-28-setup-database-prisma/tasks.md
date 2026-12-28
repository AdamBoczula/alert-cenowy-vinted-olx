# Implementation Tasks: PostgreSQL + Prisma Database Setup (`setup-database-prisma`)

- **OpenSpec change:** `openspec/changes/setup-database-prisma/`
- **Roadmap stage:** Stage 3 (`ROADMAP.md`)
- **Related documents:** [`proposal.md`](./proposal.md), [`design.md`](./design.md), [`specs/database/spec.md`](./specs/database/spec.md), [`specs/health/spec.md`](./specs/health/spec.md)

> **Gate before Phase 2 (decisions confirmed by the user):**
> 1. Approval to install Docker Engine + Compose on Ubuntu 26.04.1 LTS (`resolute`) and reminder to create a **Timeshift** snapshot.
> 2. Confirmation of ADR-04 defaults before creating the initial migration:
>    - `minPrice` / `maxPrice` as `Int?` in grosze (PLN, e.g. `15000` = `150.00 PLN`) — instead of `Decimal(10, 2)?`.
>    - `query` and `searchUrl` both as `String?` ("at least one required" enforced in Stage 5 DTO validation).

---

## 0. Environment and Infrastructure (Docker + PostgreSQL)

- [x] **0.1. Timeshift snapshot reminder and disk space check** *(required before system package installation)*
  - **Action / commands:** Remind the user to create a **Timeshift** snapshot before installing Docker packages; verify disk space with `df -h /` and check Docker Engine + Compose package availability for Ubuntu 26.04.1 LTS (`resolute`).
  - **Expected result:** Sufficient space confirmed on `/` (~186 GB free per `proposal.md`), user informed about Timeshift, installation method known for `resolute`.
  - **Requirement:** `REQ-DB-01`

- [x] **0.2. Install Docker Engine and Docker Compose (only after explicit user approval)**
  - **Action / commands:** After explicit user approval, install Docker Engine and the `docker compose` plugin (via `apt`), then verify with `docker --version` and `docker compose version`. Use `sudo` only where required.
  - **Expected result:** Working Docker daemon and `docker compose` ready to start local PostgreSQL.
  - **Requirement:** `REQ-DB-01`

- [x] **0.3. Create `docker-compose.yml` for PostgreSQL 17 Alpine**
  - **File:** `docker-compose.yml` (repository root)
  - **Expected result:** Service `postgres` (`image: postgres:17-alpine`, `container_name: alert-cenowy-postgres`, `restart: unless-stopped`), env vars (`POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `POSTGRES_PORT` with local placeholder defaults), loopback-only binding `'127.0.0.1:${POSTGRES_PORT:-5432}:5432'`, named volume `postgres_data:/var/lib/postgresql/data`, and `pg_isready` `healthcheck`.
  - **Requirement:** `REQ-DB-01`, `REQ-DB-06`

- [x] **0.4. Create `.env.example` and local `.env` (untracked)**
  - **Files:** `.env.example` (committed), `.env` (local only, copied from `.env.example`)
  - **Expected result:** `.env.example` contains only safe local placeholders (`POSTGRES_USER`, `POSTGRES_PASSWORD=change_me_local_only`, `POSTGRES_DB`, `POSTGRES_PORT=5432`, `PORT=3000`, `DATABASE_URL` pointing to `127.0.0.1:5432`). Local `.env` exists for Compose and API and stays untracked.
  - **Requirement:** `REQ-DB-01`, `REQ-DB-06`

- [x] **0.5. Update `.gitignore` and create `.prettierignore`**
  - **Files:** `.gitignore`, `.prettierignore`
  - **Expected result:** Add `apps/api/src/generated/` to `.gitignore` (keeping `.env`, `.env.local`, `.env.*.local` rules intact). Create `.prettierignore` excluding `apps/api/src/generated/`, `dist/`, `node_modules/`, and `coverage/` so `npm run format:check` ignores generated Prisma files.
  - **Requirement:** `REQ-DB-05`, `REQ-DB-06`

- [x] **0.6. Add `db:up` / `db:down` scripts and start the PostgreSQL container**
  - **File / commands:** root `package.json` (`"db:up": "docker compose up -d postgres --wait"`, `"db:down": "docker compose down"` — without `-v`), then `npm run db:up` and `docker compose ps`.
  - **Expected result:** `alert-cenowy-postgres` starts, reaches `healthy`, and listens only on `127.0.0.1:5432`.
  - **Requirement:** `REQ-DB-01`

---

## 1. Shared (`@alert-cenowy/shared`)

- [x] **1.1. Add `DatabaseStatus` and `ReadinessResponse` contracts**
  - **File:** `packages/shared/src/index.ts`
  - **Expected result:** Export `export type DatabaseStatus = 'up' | 'down';` and `export interface ReadinessResponse { status: 'ok' | 'error'; service: string; timestamp: string; database: DatabaseStatus; }`. Keep existing `PLATFORMS`, `Platform`, `isPlatform`, and `HealthResponse` unchanged.
  - **Requirement:** `REQ-HEALTH-04`, `REQ-HEALTH-05`, `REQ-HEALTH-06`, `REQ-HEALTH-07`

- [x] **1.2. Verify zero regressions and contract tests in `packages/shared`**
  - **File:** `packages/shared/src/index.spec.ts`
  - **Expected result:** `npm run test:shared` and `npm run build:shared` pass; lightweight type compatibility check added for `DatabaseStatus` / `ReadinessResponse` without altering existing `PLATFORMS` / `isPlatform` assertions.
  - **Requirement:** `REQ-HEALTH-05`, `REQ-HEALTH-06`, `REQ-HEALTH-07`

---

## 2. Backend (`@alert-cenowy/api`)

- [x] **2.1. Install aligned Prisma `7.10.1` line and PostgreSQL driver**
  - **File:** `apps/api/package.json` (plus `package-lock.json`)
  - **Commands:** Install exact versions (no `^`) in `@alert-cenowy/api`:
    - `dependencies`: `@prisma/client@7.10.1`, `@prisma/adapter-pg@7.10.1`, `pg`,
    - `devDependencies`: `prisma@7.10.1`, `@types/pg`, `dotenv`.
  - **Expected result:** `prisma`, `@prisma/client`, and `@prisma/adapter-pg` pinned strictly to `7.10.1` (avoiding `prisma@8.x` mismatch); `pg` + `@types/pg` + `dotenv` installed; `npm run audit` passes.
  - **Requirement:** `REQ-DB-05`

- [x] **2.2. Configure `apps/api/prisma.config.ts` and `apps/api/prisma/schema.prisma`**
  - **Files:** `apps/api/prisma.config.ts`, `apps/api/prisma/schema.prisma`
  - **Expected result:**
    - `prisma.config.ts` loads root `.env` (`../../.env`) and optionally local `.env` via `dotenv`, points to `prisma/schema.prisma` and `prisma/migrations`, and sets `datasource.url: process.env.DATABASE_URL ?? ''`.
    - `schema.prisma` uses `provider = "prisma-client"`, `output = "../src/generated/prisma"`, `moduleFormat = "cjs"`, `datasource db { provider = "postgresql" }` (**without** `url`).
    - Schema contains strictly:
      - enum `MarketplacePlatform` (`OLX`, `VINTED`, `@@map("marketplace_platform")`),
      - model `User` (`@@map("users")`: UUID `id`, `@unique email`, `passwordHash`, `createdAt`, `updatedAt`, `watchers` relation),
      - model `Watcher` (`@@map("watchers")`: UUID `id`, `userId` FK with `onDelete: Cascade`, `name`, `platform`, `query?`, `searchUrl?`, `minPrice?`, `maxPrice?`, `isActive @default(true)`, `createdAt`, `updatedAt`, indexes `@@index([userId, isActive])` and `@@index([userId, platform])`).
    - No `Listing` or `PriceHistory` models.
  - **Requirement:** `REQ-DB-02`, `REQ-DB-03`, `REQ-DB-04`, `REQ-DB-05`

- [x] **2.3. Verify `prisma-client` (`cjs`) compatibility with `nest build` and `ts-jest`**
  - **Action / commands:** Run `prisma generate` and confirm the generated client in `apps/api/src/generated/prisma/` compiles with `nest build` (CommonJS) and loads cleanly in `ts-jest`.
  - **Expected result:** Zero ESM/CJS import or TypeScript `strict` errors (fallback `prisma-client-js` per ADR-03 not needed).
  - **Requirement:** `REQ-DB-05`

- [x] **2.4. Update npm scripts, `eslint.config.mjs`, and Jest coverage config**
  - **Files:** root `package.json`, `apps/api/package.json`, `eslint.config.mjs`
  - **Expected result:**
    - `apps/api/package.json`: add `prisma:generate`, `prisma:migrate:dev`, `prisma:migrate:deploy`; prefix `build` and `start:dev` with `npm run prisma:generate &&`; set `"collectCoverageFrom": ["**/*.(t|j)s", "!generated/**"]`.
    - root `package.json`: add `prisma:generate`, `prisma:migrate:dev`, `prisma:migrate:deploy`; run `npm run prisma:generate` in `test:api` and `test:e2e:api`.
    - `eslint.config.mjs`: add `'**/src/generated/**'` to `ignores`, and include `'apps/api/prisma.config.ts'` in the non-type-checked section.
    - Confirmed `process.cwd()` resolves to `apps/api` under `npm --workspace=@alert-cenowy/api run prisma:generate`.
  - **Requirement:** `REQ-DB-05`

- [x] **2.5. Create initial migration `init_user_watcher` and verify idempotency**
  - **Files / commands:** `apps/api/prisma/migrations/<timestamp>_init_user_watcher/migration.sql` (generated via `prisma migrate dev --name init_user_watcher`), followed by running `npm run prisma:migrate:deploy` twice.
  - **Expected result:** SQL migration committed, creating `marketplace_platform`, `users`, `watchers`, `UNIQUE` on `users.email`, `watchers.user_id -> users.id ON DELETE CASCADE`, and both composite indexes (no `Listing`/`PriceHistory`). Second `prisma migrate deploy` reports `No pending migrations to apply`.
  - **Requirement:** `REQ-DB-02`, `REQ-DB-03`, `REQ-DB-04`, `REQ-DB-05`

- [x] **2.6. Implement `PrismaModule` and `PrismaService` with unit tests**
  - **Files:**
    - `apps/api/src/modules/prisma/prisma.module.ts` (`@Global()`, exports only `PrismaService`),
    - `apps/api/src/modules/prisma/prisma.service.ts`,
    - `apps/api/src/modules/prisma/prisma.service.spec.ts`.
  - **Implementation notes:**
    - Instance-scoped `pg.Pool` (never `static pool`; `max: 5`, `connectionTimeoutMillis: 2000`, `query_timeout: 2000`) with `@prisma/adapter-pg` (`PrismaPg`).
    - Graceful handling of missing `DATABASE_URL` without throwing in constructor or `onModuleInit()` so `GET /api/health` stays `200 OK` without a database (`REQ-HEALTH-07`).
    - Attach `this.pool.on('error', () => this.logger.error('Unexpected idle PostgreSQL pool error'))`.
    - `onModuleInit()` intentionally empty (lazy connection).
    - `onModuleDestroy()` safely runs `await this.$disconnect()` and `await this.pool.end()` when initialized.
    - `checkReadiness(timeoutMs = 2000): Promise<boolean>` returns `false` when unconfigured; otherwise runs `SELECT 1` inside `Promise.race` with `clearTimeout` in `finally` and logs only safe messages without secrets.
  - **Unit tests (`prisma.service.spec.ts`):** missing `DATABASE_URL`, readiness `true`, readiness `false` with safe logging, timeout clearing timers, and `onModuleDestroy()` with and without pool.
  - **Requirement:** `REQ-DB-05`, `REQ-DB-06`, `REQ-HEALTH-04`, `REQ-HEALTH-06`, `REQ-HEALTH-07`

- [x] **2.7. Extract `HealthModule`, `HealthController`, and `HealthService` with unit tests**
  - **Files:**
    - `apps/api/src/modules/health/health.module.ts`,
    - `apps/api/src/modules/health/health.service.ts`,
    - `apps/api/src/modules/health/health.controller.ts`,
    - `apps/api/src/modules/health/health.service.spec.ts`,
    - `apps/api/src/modules/health/health.controller.spec.ts`.
  - **Expected result:**
    - `HealthService.getHealth(): HealthResponse` returns liveness payload without calling `PrismaService`.
    - `HealthService.getReadiness(): Promise<ReadinessResponse>` calls `prismaService.checkReadiness()` and maps `true -> ok/up`, `false -> error/down`.
    - `HealthController` serves `GET /api/health` and `GET /api/health/ready`, throwing `new ServiceUnavailableException(readiness)` on `status === 'error'` (`503` without wrapper).
  - **Requirement:** `REQ-HEALTH-04`, `REQ-HEALTH-05`, `REQ-HEALTH-06`, `REQ-HEALTH-07`

- [x] **2.8. Update `AppModule` and remove redundant `AppController` / `AppService`**
  - **Files:**
    - modified: `apps/api/src/app.module.ts`,
    - removed: `apps/api/src/app.controller.ts`, `apps/api/src/app.service.ts`, `apps/api/src/app.controller.spec.ts`.
  - **Expected result:** `AppModule` configures `ConfigModule.forRoot({ isGlobal: true, envFilePath: ['.env', '../../.env'] })` and imports `PrismaModule` and `HealthModule`. `apps/api/src/main.ts` stays unchanged. `npm run test:unit` and `npm run build` pass.
  - **Requirement:** `REQ-DB-05`, `REQ-HEALTH-04`, `REQ-HEALTH-07`

---

## 3. Frontend (`apps/web`)

**Not applicable in Stage 3** — the separate frontend app `apps/web/` (Tailwind CSS, TypeScript) is planned for Stage 8 (`ROADMAP.md`).

---

## 4. Automated Tests (API E2E and Playwright E2E)

- [x] **4.1. API E2E tests for health and readiness (`apps/api/test/health.e2e-spec.ts`)**
  - **Files:** new `apps/api/test/health.e2e-spec.ts`, removed `apps/api/test/app.e2e-spec.ts`.
  - **Expected result:**
    - With PostgreSQL up: `GET /api/health` -> `200 OK` (`HealthResponse`); `GET /api/health/ready` -> `200 OK` (`ReadinessResponse`, `database: 'up'`).
    - With overridden `PrismaService` (connection failure and timeout variants): `GET /api/health/ready` -> `503 Service Unavailable` with exact 4 keys and no leaked secrets/stack trace; `GET /api/health` remains `200 OK`.
    - Clean `app.close()` in `afterAll` (no open handles).
  - **Requirement:** `REQ-DB-06`, `REQ-HEALTH-04`, `REQ-HEALTH-05`, `REQ-HEALTH-06`, `REQ-HEALTH-07`

- [x] **4.2. API E2E tests for schema and database integrity (`apps/api/test/database.e2e-spec.ts`)**
  - **File:** `apps/api/test/database.e2e-spec.ts`
  - **Expected result:** Against live PostgreSQL with migrations applied:
    1. Create `User` (`test-${randomUUID()}@example.local`) -> generated UUID `id`, `createdAt`, `updatedAt`.
    2. Duplicate `email` -> Prisma `P2002` (`UNIQUE`), original intact.
    3. Two `Watcher` records (`OLX`, `VINTED`) for one `User` -> default `isActive: true`, `watchers` relation returns both.
    4. `Watcher` for non-existent `userId` -> Prisma `P2003` (`FOREIGN KEY`), no orphan record.
    5. Unsupported platform (`'ALLEGRO'`) via raw SQL -> rejected by `marketplace_platform` enum.
    6. `ON DELETE CASCADE`: deleting `User A` (2 alerts) removes both alerts; `User B` (1 alert) stays intact.
    7. `information_schema.tables` (`table_schema = 'public'`): `users`, `watchers`, `_prisma_migrations` exist; `Listing`/`listings` and `PriceHistory`/`price_history` do not.
    8. Clean up all test records and `await app.close()`.
  - **Requirement:** `REQ-DB-02`, `REQ-DB-03`, `REQ-DB-04`, `REQ-DB-05`

- [x] **4.3. Update `playwright.config.ts` and smoke tests in `e2e/health.spec.ts`**
  - **Files:** `playwright.config.ts`, `e2e/health.spec.ts`
  - **Expected result:**
    - `playwright.config.ts` passes `env: { ...process.env, PORT: String(PORT) }` in `webServer`.
    - `e2e/health.spec.ts` preserves both `GET /api/health` tests and adds `GET /api/health/ready` smoke tests via `APIRequestContext` and Chromium.
  - **Requirement:** `REQ-HEALTH-04`, `REQ-HEALTH-05`, `REQ-HEALTH-07`

- [x] **4.4. Run full `npm run guardrails` quality gate**
  - **Commands:** `npm run db:up && npm run prisma:migrate:deploy && npm run guardrails`.
  - **Expected result:** All steps (`lint`, `format:check`, `audit`, `build`, `test:unit`, `test:e2e`) exit `0` with no open handles and zero errors on `apps/api/src/generated/`.
  - **Requirement:** `REQ-DB-01`..`REQ-DB-06`, `REQ-HEALTH-04`..`REQ-HEALTH-07`

---

## 5. QA Scenarios (manual/exploratory with `test-evidence`)

- [ ] **5.1. Verify PostgreSQL container and data persistence across restart** *(BLOCKED-ENV in the current session — `/var/run/docker.sock` is unavailable before re-login after `usermod -aG docker adam`; `docker-compose.yml` and `127.0.0.1:5432` binding confirmed via `ss -tlnp`; awaiting one-time user confirmation via e.g. `docker compose restart postgres` in a new session with the `docker` group)*
  - **Action:** Check `docker compose ps` (`healthy`, bound only to `127.0.0.1:5432`). Insert a test `User` + `Watcher`, restart the container (`docker compose stop postgres && docker compose start postgres` or `npm run db:down && npm run db:up` **without** `-v`), wait for `healthy`, verify the records persisted, then clean up test data.
  - **Expected result:** Records survive container restart and remain consistent.
  - **Requirement:** `REQ-DB-01`

- [x] **5.2. Verify `/api/health` and `/api/health/ready` in Chromium (DB online and DB offline)**
  - **Action:** Start the backend (`apps/api`) and open in Chromium:
    1. With PostgreSQL up: `http://127.0.0.1:<port>/api/health` (`200 OK`) and `http://127.0.0.1:<port>/api/health/ready` (`200 OK`, `database: "up"`, `service: "alert-cenowy-api"`).
    2. With PostgreSQL unreachable: `/api/health/ready` -> `503 Service Unavailable` (`status: "error"`, `database: "down"`, zero leakage of `DATABASE_URL`, password, DB username, port, or stack trace); `/api/health` -> still `200 OK` (`HealthResponse`).
    3. Reconnect to PostgreSQL and confirm `/api/health/ready` returns `200 OK`.
  - **Expected result:** Correct HTTP codes and payloads in both states; zero sensitive data leaked in `503`.
  - **Requirement:** `REQ-DB-06`, `REQ-HEALTH-04`, `REQ-HEALTH-05`, `REQ-HEALTH-06`, `REQ-HEALTH-07`

- [x] **5.3. Save test evidence (`test-evidence/`) and QA report**
  - **Files:** `openspec/changes/setup-database-prisma/test-evidence/*.png`, `openspec/changes/setup-database-prisma/qa-report.md`
  - **Expected result:** Chromium screenshots captured for `/api/health` (`200`), `/api/health/ready` (`200` DB online), `/api/health/ready` (`503` DB offline), and `/api/health` (`200` DB offline), plus a concise `qa-report.md`.
  - **Requirement:** `REQ-DB-01`, `REQ-HEALTH-05`, `REQ-HEALTH-06`, `REQ-HEALTH-07`

- [x] **5.4. Repository audit (`git status`, `.env.example`, `.gitignore`)**
  - **Action:** Inspect `git status` (and `git diff --stat`), `.env.example`, and `.gitignore`.
  - **Expected result:** No tracked `.env`, no real secrets/passwords, and `apps/api/src/generated/` is ignored by Git and absent from `git status`.
  - **Requirement:** `REQ-DB-05`, `REQ-DB-06`

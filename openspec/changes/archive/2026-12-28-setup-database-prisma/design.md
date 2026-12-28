# Technical Design: PostgreSQL + Prisma Database Setup (`setup-database-prisma`)

- **OpenSpec change:** `openspec/changes/setup-database-prisma/`
- **Roadmap stage:** Stage 3 (`ROADMAP.md`)
- **Status:** Draft (Phase 1 — for Senior Dev review and user approval)
- **Related documents:** [`proposal.md`](./proposal.md), [`specs/database/spec.md`](./specs/database/spec.md), [`specs/health/spec.md`](./specs/health/spec.md)

---

## 1. Context and Architectural Goals

Stages 1–2 established the monorepo (`apps/api`, `packages/shared`), the basic liveness endpoint `GET /api/health`, and the quality harness (ESLint 9, Prettier, Jest 29 + Supertest, Playwright, `npm run guardrails`). What is missing is a persistent storage layer.

Stage 3 delivers a **minimal, safe, and reproducible database foundation**:

- a local **PostgreSQL** instance in Docker Compose with a persistent volume and `healthcheck`,
- **Prisma `7.10.1`** integrated with NestJS 11 (`@alert-cenowy/api`) following the modular monolith layout,
- the initial migration covering only the relational core (**`User` + `Watcher`**), ready for auth (Stage 4) and watcher CRUD (Stage 5),
- separation between the lightweight **liveness check** (`GET /api/health`) and the database-backed **readiness check** (`GET /api/health/ready`),
- zero regressions in existing tests and clear expectations for `npm run guardrails`.

> **Environment note:** Docker Engine + Compose installation on Ubuntu 26.04.1 LTS (`resolute`) and npm dependency installation take place in **Phase 2** after user approval.

---

## 2. Architecture Decision Records (ADR)

### ADR-01: PostgreSQL in Docker Compose (vs native installation)

- **Decision:** Run PostgreSQL locally in **Docker Compose** using **`postgres:17-alpine`**, a named volume `postgres_data`, a `pg_isready` `healthcheck`, and loopback-only port binding **`127.0.0.1:${POSTGRES_PORT:-5432}:5432`**.
- **Alternatives:**
  - *Native PostgreSQL via `apt`*: requires manual version, role, and service management and is harder to reproduce identically on another machine / home server (Stage 10).
  - *SQLite*: does not mirror the target production database (enums, UUID types, pool behavior, PostgreSQL migrations).
- **Rationale:** Docker Compose provides reproducibility, easy local start/stop (`db:up` / `db:down`), and prepares directly for Stage 10 (home server deployment). Binding to `127.0.0.1` prevents accidentally exposing the database port to the LAN/Wi-Fi.

### ADR-02: Pin Prisma `7.10.1` + `@prisma/adapter-pg` + instance-scoped `pg.Pool`

- **Decision:** Pin **`7.10.1`** (without `^`) for `prisma`, `@prisma/client`, and `@prisma/adapter-pg`, alongside `pg` (`^8.x`), `@types/pg`, and `dotenv` in `@alert-cenowy/api`. Move connection configuration into **`apps/api/prisma.config.ts`** (no `url` in `schema.prisma`). `PrismaService` creates an **instance-scoped** `pg.Pool` from `ConfigService` (never a `static pool`) and closes it in `onModuleDestroy()`.
- **Alternatives:**
  - *Installing `prisma@latest` (`8.0.1`)*: npm tags diverge between CLI `prisma@8.0.1` and `@prisma/client@7.10.1` / `@prisma/adapter-pg@7.10.1`, causing generator/runtime mismatches.
  - *Static shared pool (`static pool`)*: closing the app in one Jest/Supertest suite would close the pool for subsequent suites (`Cannot use a pool after calling end on the pool`).
  - *Prisma 6 without driver adapter*: older major line instead of the current Prisma 7 standard.
- **Rationale:** Prisma 7 requires driver adapters (`@prisma/adapter-pg`) and `prisma.config.ts`. An instance-scoped `Pool` isolates `TestingModule` instances in Jest and closes handles cleanly.

### ADR-03: Prisma Client Generator Strategy for CommonJS in NestJS

- **Decision:** In `apps/api/prisma/schema.prisma`, use **`prisma-client`** with explicit **`output = "../src/generated/prisma"`** and **`moduleFormat = "cjs"`** (matching `"module": "commonjs"` in `apps/api/tsconfig.json`). The generated directory is:
  - added to **`.gitignore`** (`apps/api/src/generated/`),
  - excluded in **`eslint.config.mjs`** (`'**/src/generated/**'`),
  - excluded in **Jest `collectCoverageFrom`** (`"!generated/**"`),
  - excluded in **`.prettierignore`** (`apps/api/src/generated/`),
  - generated via an explicit **`prisma:generate`** script run before `build:api`, `dev:api`, `test:api`, and `test:e2e:api`.
- **Fallback plan (if `ts-jest`/`nest build` incompatibility surfaces in Phase 2):** switch `provider = "prisma-client-js"` with the same `output`, ignores, and npm scripts — no domain code changes required.
- **Alternatives:**
  - *Committing generated client to Git*: pollutes diffs and PRs with thousands of generated lines.
  - *Default `node_modules/.prisma/client`*: Prisma 7 requires an explicit `output` and recommends generating outside `node_modules`.
  - *Automatic `postinstall`*: less transparent for learning and prone to failing `npm install` in incomplete environments.
- **Rationale:** Full CommonJS compatibility (`nest build` compiles `src/generated/prisma/` into `dist/generated/prisma/`), clean PRs, zero false ESLint/Prettier noise, and accurate coverage metrics.

### ADR-04: Initial Migration Scope (`User` + `Watcher`) and Open Questions

- **Decision:** The initial migration creates only the `MarketplacePlatform` enum and the **`users`** (`User`) and **`watchers`** (`Watcher`) tables. `Listing` and `PriceHistory` are intentionally deferred to Stage 8.
- **Key details and adopted defaults:**
  1. **Prices (`minPrice`, `maxPrice`) — `Int?` in grosze (PLN).**
     - *Why:* avoids floating-point rounding errors, keeps SQL comparisons/indexes simple, and serializes cleanly to JSON (unlike `Prisma.Decimal`). Example: `15000` represents `150.00 PLN`, supporting fractional Vinted prices (`49.99 PLN` -> `4999`).
     - *Currency:* PLN-only for now (no unused `currency` column before it is needed).
  2. **`query` and `searchUrl` in `Watcher` — both `String?` (nullable).**
     - *Why:* supports a keyword phrase, a direct OLX/Vinted search URL, or both. The "at least one required" rule will be enforced in Stage 5 DTO validation.
  3. **Primary keys:** `String @id @default(uuid()) @db.Uuid` — compact (16 B) native PostgreSQL UUID v4 that does not leak record count or insertion order (safer for multi-tenant APIs than `SERIAL`).
  4. **SQL naming (`@map`/`@@map`):** Prisma models are named `User` and `Watcher`, while PostgreSQL uses **`users`** and **`watchers`** with `snake_case` columns. This avoids colliding with the reserved `user` keyword in PostgreSQL.

### ADR-05: Separating Liveness (`GET /api/health`) vs Readiness (`GET /api/health/ready`) and Lazy Connect

- **Decision:**
  - `PrismaService.onModuleInit()` **does not** call `await this.$connect()`. Connections open **lazily** on the first query (e.g. `SELECT 1`).
  - `GET /api/health` (liveness) never touches `PrismaService` and always returns `200 OK` (`HealthResponse`) regardless of database state (`REQ-HEALTH-07`).
  - `GET /api/health/ready` (readiness) calls `PrismaService.checkReadiness()`, which runs `SELECT 1` with a timeout (`2000 ms`) and returns `200 OK` or `503 Service Unavailable` with `ReadinessResponse`.
- **Alternatives:**
  - *`await this.$connect()` in `onModuleInit()`*: crashes API startup when PostgreSQL is stopped, preventing liveness `GET /api/health` from returning `200 OK`.
  - *Checking DB inside `/api/health`*: conflates liveness and readiness — orchestrators would restart healthy API containers during brief DB outages.
- **Rationale:** Production Kubernetes-style health pattern; also keeps unit tests and liveness smoke tests independent of a live database at boot time.

### ADR-06: NestJS Module Structure (Modular Monolith)

- **Decision:**
  - Create a global **`apps/api/src/modules/prisma/`** module (`@Global()` `PrismaModule` exporting only `PrismaService`).
  - Move health/readiness endpoints out of `AppController`/`AppService` into **`apps/api/src/modules/health/`** (`HealthModule`, `HealthController`, `HealthService`).
  - Remove the unused `AppController`, `AppService`, and `app.controller.spec.ts` — `AppModule` acts purely as the composition root (`ConfigModule`, `PrismaModule`, `HealthModule`).
  - Routes remain unchanged: `GET /api/health` and the new `GET /api/health/ready`.
- **Alternatives:**
  - *Adding `/health/ready` to `AppController`*: leaves domain logic at root level instead of `modules/<domain>/`.
  - *Importing `PrismaModule` manually in every feature module*: valid, but adds repetitive boilerplate across `auth`, `watchers`, `listings`, and `health`.
- **Rationale:** Matches the target modular monolith architecture; `health` interacts with the database strictly through the exported `PrismaService.checkReadiness()` port.

---

## 3. Database Schema and `prisma.config.ts`

### 3.1. `apps/api/prisma/schema.prisma` (Prisma `7.10.1` — no `url` in `datasource`)

```prisma
generator client {
  provider     = "prisma-client"
  output       = "../src/generated/prisma"
  moduleFormat = "cjs"
}

datasource db {
  provider = "postgresql"
}

enum MarketplacePlatform {
  OLX
  VINTED

  @@map("marketplace_platform")
}

model User {
  id           String    @id @default(uuid()) @db.Uuid
  email        String    @unique
  passwordHash String    @map("password_hash")
  createdAt    DateTime  @default(now()) @map("created_at")
  updatedAt    DateTime  @updatedAt @map("updated_at")
  watchers     Watcher[]

  @@map("users")
}

model Watcher {
  id        String              @id @default(uuid()) @db.Uuid
  userId    String              @map("user_id") @db.Uuid
  name      String
  platform  MarketplacePlatform
  query     String?
  searchUrl String?             @map("search_url")
  minPrice  Int?                @map("min_price") // PLN grosze, e.g. 15000 = 150.00 PLN
  maxPrice  Int?                @map("max_price") // PLN grosze, e.g. 30000 = 300.00 PLN
  isActive  Boolean             @default(true) @map("is_active")
  createdAt DateTime            @default(now()) @map("created_at")
  updatedAt DateTime            @updatedAt @map("updated_at")

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId, isActive])
  @@index([userId, platform])
  @@map("watchers")
}
```

**Why these indexes (B-Tree leftmost prefix rule)?**
- `@@index([userId, isActive])` accelerates both `WHERE user_id = ? AND is_active = true` (active alerts / future scheduler) and plain `WHERE user_id = ?` (listing all alerts and cascade deletes).
- `@@index([userId, platform])` accelerates filtering a user's alerts by platform (`OLX` / `VINTED`).
- A separate `@@index([userId])` would be redundant because `user_id` is already the leading column in both composite indexes.

> **Spec alignment (`REQ-DB-03`):** `MarketplacePlatform` matches `PLATFORMS` / `Platform` from `@alert-cenowy/shared` exactly. `Listing` and `PriceHistory` are intentionally excluded from the initial migration (`REQ-DB-05`).

### 3.2. `apps/api/prisma.config.ts`

This file lives in `apps/api/` (owned by `@alert-cenowy/api`), while the monorepo shares a **single root `.env`** so both `docker compose` and the API read the same variables.

```ts
import path from 'node:path';
import dotenv from 'dotenv';
import { defineConfig } from 'prisma/config';

// Loads the root .env (shared with docker-compose.yml) and optionally a local apps/api/.env
dotenv.config({ path: path.resolve(process.cwd(), '../../.env') });
dotenv.config();

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    // Intentionally avoid env('DATABASE_URL'), which throws when .env is missing
    // and would break `prisma generate` during a clean build/CI run.
    // Migration commands (migrate dev/deploy) still require a valid URL and fail on an empty string.
    url: process.env.DATABASE_URL ?? '',
  },
});
```

> **Implementation note:** Confirm that running `prisma` via `npm --workspace=@alert-cenowy/api` sets `process.cwd()` to `apps/api` so `../../.env` resolves to the repository root `.env`.

### 3.3. Loading `.env` in NestJS (`AppModule`)

```ts
ConfigModule.forRoot({
  isGlobal: true,
  envFilePath: ['.env', '../../.env'],
})
```

With `['.env', '../../.env']`:
- running from the **repo root** (e.g. `playwright.config.ts`: `node apps/api/dist/main.js`) finds `./.env`,
- running from **`apps/api/`** (e.g. `npm --workspace=@alert-cenowy/api run start:dev` or `jest`) finds `../../.env` (or a local `apps/api/.env` override if present).

---

## 4. File and Module Layout

```text
/
├── docker-compose.yml                     # NEW: PostgreSQL 17 Alpine + volume + healthcheck
├── .env.example                           # NEW: safe local placeholders
├── .prettierignore                        # NEW: ignore apps/api/src/generated/
├── .gitignore                             # MOD: ignore apps/api/src/generated/
├── eslint.config.mjs                      # MOD: ignore generated/** + lint prisma.config.ts
├── playwright.config.ts                   # MOD: pass env (PORT/DATABASE_URL) to webServer
├── package.json                           # MOD: db:* and prisma:* scripts + prisma:generate integration
├── packages/shared/src/
│   ├── index.ts                           # MOD: DatabaseStatus, ReadinessResponse (HealthResponse unchanged)
│   └── index.spec.ts                      # no regressions
├── apps/api/
│   ├── package.json                       # MOD: Prisma 7.10.1 deps + !generated/** in Jest coverage
│   ├── prisma.config.ts                   # NEW: Prisma 7 configuration
│   ├── prisma/
│   │   ├── schema.prisma                  # NEW: MarketplacePlatform + User + Watcher
│   │   └── migrations/
│   │       └── <timestamp>_init_user_watcher/
│   │           └── migration.sql          # NEW (generated in Phase 2)
│   ├── src/
│   │   ├── generated/prisma/              # GENERATED (gitignore + eslint/prettier/coverage ignore)
│   │   ├── main.ts                        # unchanged
│   │   ├── app.module.ts                  # MOD: ConfigModule + PrismaModule + HealthModule
│   │   └── modules/
│   │       ├── prisma/
│   │       │   ├── prisma.module.ts       # NEW (@Global)
│   │       │   └── prisma.service.ts      # NEW (instance Pool, lazy connect, checkReadiness)
│   │       └── health/
│   │           ├── health.module.ts       # NEW
│   │           ├── health.controller.ts   # NEW (GET /api/health, GET /api/health/ready)
│   │           ├── health.service.ts      # NEW (getHealth, getReadiness)
│   │           ├── health.controller.spec.ts  # NEW (unit tests with mock)
│   │           └── health.service.spec.ts     # NEW (unit tests with mocked PrismaService)
│   └── test/
│       ├── health.e2e-spec.ts             # NEW/REPLACES app.e2e-spec.ts: 200, 503, liveness isolation
│       └── database.e2e-spec.ts           # NEW: UNIQUE, FK, ON DELETE CASCADE, no Listing/PriceHistory
└── e2e/
    └── health.spec.ts                     # MOD: smoke tests for /api/health and /api/health/ready in Chromium
```

### Module Dependency Diagram

```mermaid
flowchart LR
    Client["HTTP Client / Playwright"] --> HealthCtrl["HealthController (/api/health, /api/health/ready)"]
    HealthCtrl --> HealthSvc["HealthService"]
    HealthSvc -->|"explicit port: checkReadiness()"| PrismaSvc["PrismaService (@Global PrismaModule)"]
    PrismaSvc -->|"instance pg.Pool + PrismaPg"| PG[("PostgreSQL 17 (Docker Compose)")]
    HealthSvc -.->|"GET /api/health — no DB access"| HealthCtrl
    Shared["@alert-cenowy/shared (HealthResponse, ReadinessResponse, Platform)"] -.-> HealthCtrl
    Shared -.-> HealthSvc
```

---

## 5. `@alert-cenowy/shared` and REST API Contracts

### 5.1. Contracts in `packages/shared/src/index.ts`

Existing `PLATFORMS`, `Platform`, `isPlatform`, and `HealthResponse` remain **unchanged** (full backwards compatibility). Additions:

```ts
export type DatabaseStatus = 'up' | 'down';

export interface ReadinessResponse {
  status: 'ok' | 'error';
  service: string;
  timestamp: string;
  database: DatabaseStatus;
}
```

### 5.2. Endpoints

| Method & Path | Type | DB Dependency | Success | Error |
| --- | --- | --- | --- | --- |
| `GET /api/health` | Liveness | **None** | `200 OK` (`HealthResponse`) | — (always `200 OK` while Node process is alive) |
| `GET /api/health/ready` | Readiness | `SELECT 1` (2s timeout) | `200 OK` (`ReadinessResponse`) | `503 Service Unavailable` (`ReadinessResponse`) |

#### Example `GET /api/health/ready` — `200 OK`

```json
{
  "status": "ok",
  "service": "alert-cenowy-api",
  "timestamp": "2026-12-28T18:30:00.000Z",
  "database": "up"
}
```

#### Example `GET /api/health/ready` — `503 Service Unavailable`

```json
{
  "status": "error",
  "service": "alert-cenowy-api",
  "timestamp": "2026-12-28T18:30:00.000Z",
  "database": "down"
}
```

#### Returning `503` in NestJS

`HealthController` calls `const readiness = await this.healthService.getReadiness();` and when `readiness.status === 'error'`, throws:

```ts
throw new ServiceUnavailableException(readiness);
```

- **Why:** idiomatic NestJS (flows through the standard exception filter, avoids manual `@Res()` handling), and passing a plain object causes NestJS to serialize `ReadinessResponse` directly with no wrapper.
- E2E tests assert the exact 4 keys (`status`, `service`, `timestamp`, `database`) to guarantee no wrapper and no leaked details.

### 5.3. `PrismaService` Design Rules

- Extends `PrismaClient` (imported from `../../generated/prisma/client`).
- Constructor receives `ConfigService`:
  - reads `DATABASE_URL` via `configService.get<string>('DATABASE_URL')`,
  - **never throws when `DATABASE_URL` is missing** so liveness `GET /api/health` can still answer `200 OK` (`REQ-HEALTH-07`); sets `isConfigured = false`, logs a warning (without secrets), and returns `false` immediately from `checkReadiness()`,
  - when configured, creates `pool = new Pool({ connectionString, max: 5, connectionTimeoutMillis: 2000, query_timeout: 2000 })`, passes `new PrismaPg(pool)` to `super({ adapter })`, and stores `this.pool = pool`,
  - attaches `this.pool.on('error', () => this.logger.error('Unexpected idle PostgreSQL pool error'))` so database restarts do not crash Node with an unhandled `'error'` event.
- `onModuleInit()`: intentionally empty (lazy connection).
- `onModuleDestroy()`: safely runs `await this.$disconnect()` (when configured) and `await this.pool.end()` (when created).
- `checkReadiness(timeoutMs = 2000): Promise<boolean>`:
  - returns `false` if `!this.isConfigured`,
  - runs `this.$queryRaw\`SELECT 1\`` inside `Promise.race` with a timer cleared via `clearTimeout` in `finally` (prevents open handles in Jest),
  - on error, logs only a safe message (sanitized code, no `DATABASE_URL`, no full driver error object) and returns `false`.

---

## 6. Environment Configuration

### 6.1. `docker-compose.yml` (repository root)

```yaml
services:
  postgres:
    image: postgres:17-alpine
    container_name: alert-cenowy-postgres
    restart: unless-stopped
    environment:
      POSTGRES_USER: ${POSTGRES_USER:-alert_cenowy}
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:-change_me_local_only}
      POSTGRES_DB: ${POSTGRES_DB:-alert_cenowy}
    ports:
      - '127.0.0.1:${POSTGRES_PORT:-5432}:5432'
    volumes:
      - postgres_data:/var/lib/postgresql/data
    healthcheck:
      test:
        [
          'CMD-SHELL',
          'pg_isready -U ${POSTGRES_USER:-alert_cenowy} -d ${POSTGRES_DB:-alert_cenowy}',
        ]
      interval: 5s
      timeout: 5s
      retries: 10

volumes:
  postgres_data:
```

> **Tip:** `POSTGRES_USER`, `POSTGRES_PASSWORD`, and `POSTGRES_DB` are applied by the PostgreSQL image only when initializing an empty volume. Changing the password later requires `ALTER USER` or recreating the volume.

### 6.2. `.env.example` (repository root)

```dotenv
# Local environment for Alert Cenowy (copy to .env — .env is listed in .gitignore)
# The values below are non-production placeholders for local development only.

# PostgreSQL (Docker Compose)
POSTGRES_USER=alert_cenowy
POSTGRES_PASSWORD=change_me_local_only
POSTGRES_DB=alert_cenowy
POSTGRES_PORT=5432

# Backend NestJS (@alert-cenowy/api)
PORT=3000
DATABASE_URL="postgresql://alert_cenowy:change_me_local_only@127.0.0.1:5432/alert_cenowy?schema=public"
```

### 6.3. `.gitignore` and `.prettierignore`

- `.gitignore`: add `apps/api/src/generated/`. `.env`, `.env.local`, `.env.*.local` are already ignored.
- `.prettierignore`: ignore `apps/api/src/generated/`, `dist/`, `node_modules/`, `coverage/` so `npm run format:check` skips generated Prisma files.

### 6.4. npm Scripts

**`apps/api/package.json`:**
- `"prisma:generate": "prisma generate"`
- `"prisma:migrate:dev": "prisma migrate dev"`
- `"prisma:migrate:deploy": "prisma migrate deploy"`
- `"build": "npm run prisma:generate && nest build"`
- `"start:dev": "npm run prisma:generate && nest start --watch"`
- Under `"jest"`: `"collectCoverageFrom": ["**/*.(t|j)s", "!generated/**"]`

**Root `package.json`:**
- `"db:up": "docker compose up -d postgres --wait"` (waits for `healthy` status)
- `"db:down": "docker compose down"` (omits `-v`, preserving data volume)
- `"prisma:generate": "npm --workspace=@alert-cenowy/api run prisma:generate"`
- `"prisma:migrate:dev": "npm --workspace=@alert-cenowy/api run prisma:migrate:dev"`
- `"prisma:migrate:deploy": "npm --workspace=@alert-cenowy/api run prisma:migrate:deploy"`
- `"test:api": "npm run build:shared && npm run prisma:generate && npm --workspace=@alert-cenowy/api test"`
- `"test:e2e:api": "npm run build:shared && npm run prisma:generate && npm --workspace=@alert-cenowy/api run test:e2e"`

### 6.5. `eslint.config.mjs` Changes

1. Add `'**/src/generated/**'` to `ignores`.
2. Add `'apps/api/prisma.config.ts'` to the non-type-checked config block alongside `playwright.config.ts`.

### 6.6. `playwright.config.ts` Changes

With `ConfigModule.forRoot({ envFilePath: ['.env', '../../.env'] })`, `node apps/api/dist/main.js` launched from the repo root reads `.env` directly. Passing `env` explicitly in `webServer` also forwards CI environment variables:

```ts
webServer: {
  command: `PORT=${PORT} node apps/api/dist/main.js`,
  url: `${BASE_URL}/api/health`,
  reuseExistingServer: !process.env.CI,
  timeout: 30_000,
  env: {
    ...process.env,
    PORT: String(PORT),
  },
},
```

---

## 7. Security and Fault Tolerance

| Threat | Mitigation |
| --- | --- |
| Password / `DATABASE_URL` leaked over HTTP | `/api/health/ready` returns only the fixed `ReadinessResponse` object (`status`, `service`, `timestamp`, `database`), never raw exception messages. |
| Secrets leaked in logs | `PrismaService` logs only short technical messages (e.g. missing config or sanitized error code, no URI/password). |
| Secrets committed to Git | `.env` in `.gitignore`; `.env.example` contains only local placeholders (`change_me_local_only`). |
| Database port exposed to LAN | `docker-compose.yml` binds strictly to `127.0.0.1:5432:5432`. |
| Hung `/api/health/ready` request | `2000 ms` timeout in `pg.Pool` (`connectionTimeoutMillis`, `query_timeout`) plus `Promise.race` with `clearTimeout`. |
| API crash on PostgreSQL restart | Lazy connect in `onModuleInit()`, `pool.on('error', ...)` listener, liveness independent of DB. |
| Orphaned alerts / cross-tenant leak | Required `user_id` foreign key + `ON DELETE CASCADE` + composite indexes led by `user_id`. |
| CAPTCHA / anti-bot bypass | No OLX/Vinted requests in this change. |

---

## 8. Testing Strategy and `npm run guardrails`

### 8.1. Unit Tests (`npm run test:unit`) — no live database required

- `packages/shared/src/index.spec.ts`: existing `PLATFORMS`/`isPlatform` tests plus `ReadinessResponse` contract test.
- `apps/api/src/modules/health/health.service.spec.ts`:
  - `getHealth()` returns `HealthResponse` without calling `PrismaService`,
  - `getReadiness()` maps `true -> ok/up` and `false -> error/down`.
- `apps/api/src/modules/health/health.controller.spec.ts`:
  - `getHealth()` delegates to `HealthService.getHealth()`,
  - `getReadiness()` returns payload for `status: 'ok'` and throws `ServiceUnavailableException` with exact `ReadinessResponse` for `status: 'error'`.

### 8.2. API E2E Tests (`npm run test:e2e:api`) — Jest + Supertest + live PostgreSQL

- **`apps/api/test/health.e2e-spec.ts`:**
  1. `GET /api/health` -> `200 OK` and valid `HealthResponse`.
  2. `GET /api/health/ready` -> `200 OK`, `status: 'ok'`, `database: 'up'`, `service: 'alert-cenowy-api'`, valid ISO 8601 `timestamp`.
  3. Separate `TestingModule` overriding `PrismaService` (`checkReadiness` returns `false`, plus a timeout variant):
     - `GET /api/health/ready` -> `503 Service Unavailable`, exact 4 keys (`status`, `service`, `timestamp`, `database`), negative assertions that JSON contains no `postgresql://`, `DATABASE_URL`, password, username, or `stack`.
     - `GET /api/health` -> still `200 OK` with valid `HealthResponse` (`REQ-HEALTH-07`).
- **`apps/api/test/database.e2e-spec.ts`:**
  1. Create `User` with unique email (`test-${randomUUID()}@example.local`) -> generated UUID `id`, `createdAt`, `updatedAt`.
  2. Duplicate `email` -> Prisma `P2002` (`UNIQUE`).
  3. Create two `Watcher` records (`OLX`, `VINTED`) for one `User` -> default `isActive: true`, `user.watchers` returns both.
  4. Create `Watcher` with non-existent `userId` -> Prisma `P2003` (`FOREIGN KEY`).
  5. Insert unsupported platform (`'ALLEGRO'`) via raw SQL -> rejected by `marketplace_platform` enum.
  6. `ON DELETE CASCADE`: deleting `User A` (2 alerts) removes both alerts while `User B` (1 alert) remains untouched.
  7. Inspect `information_schema.tables` for `public`: `users`, `watchers`, `_prisma_migrations` exist; `Listing`/`listings` and `PriceHistory`/`price_history` do not.
  8. Clean up all test records in `afterEach`/`afterAll` and close the app cleanly (`await app.close()`).

### 8.3. Playwright E2E Tests (`npm run test:e2e:pw`)

- **`e2e/health.spec.ts`:**
  - keeps both existing `GET /api/health` tests,
  - adds `GET /api/health/ready` smoke tests via `APIRequestContext` (`200`, `status: 'ok'`, `database: 'up'`) and Chromium (`200`, contains `"alert-cenowy-api"` and `"database":"up"`).

### 8.4. Impact on `npm run guardrails`

- `lint`, `format:check`, `audit`, `build`, and `test:unit` run **without a running database**.
- `test:e2e` (API E2E + Playwright readiness smoke) **requires a running PostgreSQL container with migrations applied**:

```bash
npm run db:up
npm run prisma:migrate:deploy
npm run guardrails
```

---

## 9. Risks and Mitigations

| Risk | Impact | Mitigation |
| --- | --- | --- |
| `prisma-client` (`moduleFormat = "cjs"`) incompatibility with `ts-jest` / `nest build` | Medium — blocks build/tests | Verified immediately in Phase 2; fallback to `prisma-client-js` ready without changing models or `PrismaService`. |
| Generated Prisma files break ESLint / Prettier / coverage | Medium — red `guardrails` | Excluded in `.gitignore`, `eslint.config.mjs`, `.prettierignore`, and Jest `collectCoverageFrom`. |
| Version mismatch between `prisma` CLI and `@prisma/client` | High — runtime failures | Exact pin `7.10.1` (no `^`) for `prisma`, `@prisma/client`, `@prisma/adapter-pg`. |
| Open handles / timers in Jest | Medium — hanging E2E runs | Instance-scoped `pg.Pool`, `onModuleDestroy()`, `clearTimeout` in `finally`, `await app.close()` in `afterAll`. |
| Missing `.env` during `prisma generate` or root execution | Medium — CI/Playwright failure | Avoid throwing `env()` in `prisma.config.ts`, load `../../.env`; use `envFilePath: ['.env', '../../.env']` in NestJS. |
| Changing `minPrice`/`maxPrice` decision (`Int` vs `Decimal`) | Low — easy before first migration | Confirmed at approval gate before running `prisma migrate dev`. |
| Docker package availability on Ubuntu 26.04.1 (`resolute`) | Medium — delays Phase 2 | Verify `apt-cache policy` before installing in Phase 2. |

---

## 10. Learning Highlights

1. **Liveness vs Readiness (`health` vs `health/ready`):** separating "is the process alive?" from "are dependencies responding?" so transient database outages do not prevent startup or trigger unnecessary restarts.
2. **Prisma 7 and driver adapters:** `prisma.config.ts` replacing `url` in `schema.prisma`, explicit `pg.Pool` + `@prisma/adapter-pg`, and managing pool lifecycle to avoid leaks in production and tests.
3. **PostgreSQL relational modeling & multi-tenancy:** UUID primary keys, `@@map("users")` (avoiding the reserved `user` keyword), `ON DELETE CASCADE`, composite indexes using the leftmost-prefix rule, and integer prices (grosze).
4. **Safe diagnostic contracts:** returning useful `503` readiness payloads for monitoring without ever exposing credentials or internal infrastructure details.

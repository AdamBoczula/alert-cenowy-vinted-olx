# Change Proposal: PostgreSQL + Prisma Database Setup (`setup-database-prisma`)

- **Roadmap stage:** Stage 3 (`ROADMAP.md`)
- **Status:** Draft (Phase 1 — OpenSpec planning)
- **Affected domains:** `specs/database/`, `specs/health/`

## Problem and Business Goal

After completing Stage 1 (monorepo + NestJS skeleton) and Stage 2 (OpenSpec workflow + test harness and guardrails), Alert Cenowy (OLX & Vinted) still lacks a persistent storage layer. Without a relational database and ORM, we cannot safely implement user registration and login (Stage 4), per-user `Watcher` configuration storage (Stage 5), or listing and price history (Stage 8).

The goal of this change is to establish a reliable, reproducible data foundation using **PostgreSQL** running locally in **Docker Compose** and **Prisma `7.10.1`** integrated with the NestJS backend (`@alert-cenowy/api`), along with the initial migration for the relational core (**`User` + `Watcher`**) and a separate readiness endpoint **`GET /api/health/ready`**.

## Agreed Environmental and Technical Context

- **Local environment:** Ubuntu 26.04.1 LTS (`resolute`), ~186 GB free disk space on `/`, initially without Docker or PostgreSQL installed.
- **PostgreSQL runtime:** Docker Engine + Compose installation happens in Phase 2 after explicit user approval; the database is configured in `docker-compose.yml` with a persistent volume.
- **Backend:** NestJS 11 (`@alert-cenowy/api`), Node `v24.24.0`, TypeScript `strict` (CommonJS), Jest 29 + Supertest, Playwright `1.66.1`.
- **ORM:** Aligned **Prisma `7.10.1`** line (`prisma`, `@prisma/client`, `@prisma/adapter-pg` + `pg`).
- **Shared contracts:** `packages/shared/` (`@alert-cenowy/shared`).

## Scope of Changes

### In scope

1. **PostgreSQL** container configuration in `docker-compose.yml` (persistent volume, container healthcheck, environment-based configuration).
2. `.env.example` with safe placeholder environment variables for the database and API, ensuring real secrets (`.env`) stay out of Git.
3. **Prisma `7.10.1`** initialization (`prisma`, `@prisma/client`, `@prisma/adapter-pg` + `pg`) and `PrismaService` integration with the NestJS application lifecycle.
4. Initial reproducible Prisma migration for the relational core:
   - **`User`** model (identifier, unique email, password hash field ready for Stage 4, created/updated timestamps),
   - **`Watcher`** model (`1:N` relation to `User` via `userId` with `onDelete: Cascade`, platform `OLX`/`VINTED`, basic search fields ready for Stage 5, active flag, timestamps, indexes for per-user queries).
5. New public readiness endpoint **`GET /api/health/ready`** verifying database connectivity (`SELECT 1`), returning `200 OK` when healthy or `503 Service Unavailable` when unavailable.
6. Full backwards compatibility for the lightweight liveness check **`GET /api/health`** (`200 OK` regardless of database state).
7. Unit, integration, and E2E test coverage (including mocked DB failures and regression checks for `GET /api/health`).

### Out of scope

- Registration, login, JWT refresh endpoints, `AuthGuard`, and `@CurrentUser()` decorator (Stage 4).
- Password hashing (`argon2` / `bcrypt`) and password policy (Stage 4).
- REST CRUD endpoints for `Watcher` alerts and DTO validation for search forms (Stage 5).
- **`Listing`** and **`PriceHistory`** domain models (Stage 8).
- OLX and Vinted integrations (Stages 6–7) and Gemini Decisions AI classification (Stage 8).
- Frontend app `apps/web/` (planned for Stage 8).
- Notifications and background scheduling (Stage 9).
- Containerizing the API/frontend and home server deployment with backup strategy (Stage 10).

## User, Security, and Data Impact

- **End users:** This change is infrastructural and does not expose end-user views yet; it prepares a safe foundation for accounts and alerts in upcoming stages.
- **Secret management:** Zero real passwords, keys, or tokens in the repository. `.env` is ignored by `.gitignore`, and `.env.example` contains local-only placeholders.
- **Multi-tenant data isolation:** The schema enforces ownership of every `Watcher` by a specific `User` via a required `userId` foreign key. `onDelete: Cascade` ensures deleting a user leaves no orphaned records and does not affect other users.
- **Diagnostic information protection:** When database connectivity fails, `GET /api/health/ready` returns only a generic, safe status payload (`503 Service Unavailable`). It must never leak `DATABASE_URL`, passwords, database usernames, driver internals, or stack traces.
- **Anti-bot / CAPTCHA:** This change does not communicate with OLX or Vinted.

## Affected Domains

- `specs/database/spec.md` — new domain (`ADDED`): PostgreSQL in Docker Compose, `User` and `Watcher` models, indexes and referential integrity, reproducible Prisma `7.10.1` migrations, configuration security.
- `specs/health/spec.md` — delta against baseline spec (`ADDED`): readiness endpoint `GET /api/health/ready` and explicit independence of liveness `GET /api/health` from database availability.

## Open Questions for the User

These items did not block the baseline architecture and were confirmed as defaults before freezing the initial migration in Phase 2:

1. **Price representation and currency (`minPrice` / `maxPrice`) in `Watcher`:** store PLN amounts as integers (e.g. grosze `Int`) vs `Decimal(10, 2)` for multi-currency readiness? *(Default adopted in `design.md`: `Int?` in grosze.)*
2. **Search mode in `Watcher`:** allow optional text phrase (`query`) and optional search URL (`searchUrl`) as two independent nullable fields (validated in Stage 5), allowing one or both? *(Default adopted in `design.md`: both `String?`.)*

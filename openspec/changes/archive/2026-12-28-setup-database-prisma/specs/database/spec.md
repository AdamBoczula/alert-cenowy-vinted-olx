# Database — Delta Spec

New domain specifying the local PostgreSQL setup, the initial migration relational schema (`User` + `Watcher`), migration management with Prisma `7.10.1`, and connection configuration security.

## ADDED

### REQ-DB-01: Local PostgreSQL Environment in Docker Compose
The repository must provide a `docker-compose.yml` configuration that runs a local **PostgreSQL** instance with a persistent data volume, container health verification (`healthcheck`), and parameters injected via environment variables (without hardcoding production secrets in code).

> **Environment note:** Installing Docker Engine + Compose on Ubuntu 26.04.1 LTS (`resolute`) happens in Phase 2 after user approval.

#### Scenario: PostgreSQL container startup and readiness
- **GIVEN** Docker Engine and Docker Compose are installed on the host and the user has a local `.env` based on `.env.example`
- **WHEN** the user starts the database service from `docker-compose.yml`
- **THEN** the PostgreSQL container starts and transitions to `healthy` according to the defined `healthcheck`
- **AND** the database listens only on the configured local port

#### Scenario: Data persistence across container restart
- **GIVEN** the PostgreSQL container is running and contains saved records (e.g. a user and an assigned `Watcher`)
- **WHEN** the database container is stopped and started again without removing the volume
- **THEN** once it reaches `healthy` again, all previously saved records still exist and remain consistent

### REQ-DB-02: `User` Model (prepared for Stage 4)
The initial migration must create the `User` model/table storing:
- unique user identifier (`id`),
- unique email address (`email`),
- text field for a secure password hash (`passwordHash`) — never storing plaintext passwords,
- creation (`createdAt`) and last update (`updatedAt`) timestamps.

#### Scenario: Successful user creation
- **GIVEN** the initial migration has been applied to the database
- **WHEN** a new `User` record is stored with a valid, unused `email` and `passwordHash`
- **THEN** the record is persisted with automatically assigned unique `id`, `createdAt`, and `updatedAt`

#### Scenario: Reject duplicate email address
- **GIVEN** a `User` with a given `email` already exists in the `User` table
- **WHEN** another `User` record is inserted with the same `email`
- **THEN** the database and Prisma reject the operation with a uniqueness constraint error (`UNIQUE`)
- **AND** the existing `User` record remains unchanged

### REQ-DB-03: `Watcher` Model and `1:N` Relation to `User` (prepared for Stage 5)
The initial migration must create the `Watcher` model/table with a `1:N` relation to `User`, ready for future alert CRUD:
- unique identifier (`id`),
- required foreign key `userId` referencing `User.id` with **`onDelete: Cascade`**,
- alert label (`name`),
- marketplace platform (`platform`) restricted to values matching the `Platform` contract from `@alert-cenowy/shared` (`OLX` or `VINTED`),
- optional search source fields ready for Stage 5 (search phrase `query` and full search URL `searchUrl`),
- optional price thresholds (`minPrice`, `maxPrice`),
- active flag (`isActive`) defaulting to `true`,
- creation (`createdAt`) and last update (`updatedAt`) timestamps.

The initial migration **must not** include `Listing` or `PriceHistory` models.

#### Scenario: Creating multiple `Watcher` alerts for one user
- **GIVEN** a `User` record exists in the database
- **WHEN** two `Watcher` records are created with the same `userId` — one for `OLX`, one for `VINTED`
- **THEN** both records are stored with default `isActive = true` and automatic timestamps
- **AND** querying the user's relation returns both alerts

#### Scenario: Reject unsupported marketplace platform
- **GIVEN** a `User` record exists in the database
- **WHEN** an attempt is made to store a `Watcher` with a `platform` outside (`OLX`, `VINTED`)
- **THEN** the operation is rejected by the enum type / database constraint

#### Scenario: Reject `Watcher` for non-existent user (foreign key violation)
- **GIVEN** no `User` record exists with identifier `missingUserId`
- **WHEN** an attempt is made to create a `Watcher` with `userId = missingUserId`
- **THEN** the database and Prisma reject the operation with a foreign key error (`FOREIGN KEY`)
- **AND** no orphaned record appears in the `Watcher` table

### REQ-DB-04: Cascading Deletes and Indexes for Multi-Tenant Isolation
The database schema must:
- cascade-delete `Watcher` records when their owner `User` is deleted (`onDelete: Cascade`), without affecting any other user's data,
- define index(es) supporting efficient filtering by `userId` (in particular listing a user's alerts, active alerts, and alerts per platform).

#### Scenario: Cascade deletion of alerts when deleting a user
- **GIVEN** `User A` (with 2 `Watcher` records) and `User B` (with 1 `Watcher` record) exist in the database
- **WHEN** `User A` is deleted from the database
- **THEN** both `Watcher` records belonging to `User A` are deleted automatically
- **AND** `User B` and their `Watcher` remain untouched

### REQ-DB-05: Reproducible Migrations and Prisma `7.10.1` Integration with NestJS
The project must use the aligned **Prisma `7.10.1`** release line (`prisma`, `@prisma/client`, `@prisma/adapter-pg` + `pg`) and provide:
- an initial migration file committed to the repository that reproduces an identical schema on a clean database,
- a `PrismaService` registered in `@alert-cenowy/api` that manages database connectivity through the PostgreSQL driver adapter and releases connections on application shutdown.

#### Scenario: Reproducing the schema on a clean database
- **GIVEN** a clean, empty PostgreSQL database matching `DATABASE_URL` is running
- **WHEN** the committed Prisma migrations are applied (e.g. `prisma migrate deploy`)
- **THEN** the command succeeds and creates the `User` and `Watcher` tables, the platform enum, the `ON DELETE CASCADE` foreign key, the unique constraint on `User.email`, and the defined indexes
- **AND** running the migration command again performs no additional changes (idempotent)

#### Scenario: No premature models from future stages
- **GIVEN** the initial migration has been applied to a clean database
- **WHEN** inspecting the domain tables in the schema
- **THEN** only tables required for `User` and `Watcher` (plus Prisma's migration history table) exist
- **AND** `Listing` and `PriceHistory` tables do not exist yet

### REQ-DB-06: Configuration Security and No Secret Leakage
Database connection configuration must comply with repository security rules:
- the real `.env` file stays ignored by `.gitignore` and is never committed,
- the repository includes `.env.example` documenting required variables using non-production placeholders only,
- the application and error logs never print the password or full `DATABASE_URL` containing credentials.

#### Scenario: Verify `.env.example` and `.gitignore`
- **GIVEN** a developer clones the repository
- **WHEN** inspecting `.gitignore` and `.env.example`
- **THEN** `.env` is covered by an ignore rule in `.gitignore`
- **AND** `.env.example` defines all variables required to start PostgreSQL and connect the API without any real passwords, tokens, or production keys

#### Scenario: No sensitive data in connection errors
- **GIVEN** `@alert-cenowy/api` is configured with a `DATABASE_URL` containing a password and cannot connect to the database
- **WHEN** a connectivity check or database operation fails
- **THEN** HTTP responses returned to clients contain no password, username, or full `DATABASE_URL`

## MODIFIED

None — new domain.

## REMOVED

None — new domain.

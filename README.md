# Alert Cenowy — OLX & Vinted

## About the Project

**Alert Cenowy** is a self-hosted aggregator for **OLX** and **Vinted** listings, designed to run on a local or home server.

The main problem it solves is noise in marketplace search results — for example, searching for *Mac mini M4 Pro 24 GB RAM* regularly surfaces older models (M2), non-*Pro* versions, 16 GB RAM variants, or accessories. Each new listing will be evaluated by the **Gemini Decisions API (`gemini-decision-2`)** to quickly classify whether it matches the user's requirements (Yes/No logic without generating unnecessary text), while the application tracks prices and sends alerts for matching deals and price drops.

## Educational Goal

The project is built **deliberately and step by step**. Instead of generating the entire application at once, each stage starts with a brief discussion of architecture and technical decisions to practice a production-grade backend and full-stack setup.

## Planned Tech Stack

- **Backend:** NestJS (TypeScript) + PostgreSQL + Prisma ORM
- **Authentication:** JWT (registration/login, guards, authenticated user context)
- **AI:** Gemini Decisions API (`gemini-decision-2`) via the official `@google/genai` SDK (3 buckets: *Match* / *Review* / *Rejected*, optional image analysis)
- **Frontend:** Simple Tailwind CSS interface (with PWA support planned)
- **Notifications:** To be chosen in Stage 9 (PWA Web Push / email / SMS, e.g. SNS / messenger)
- **Target Deployment:** Docker Compose on a home server

## Working Approach

See [ROADMAP.md](./ROADMAP.md) for the detailed stage sequence and progress.

Each stage begins with aligning on design and trade-offs — code is added only after architectural decisions for that step are agreed upon.

## Running Locally

### Prerequisites

- **Node.js `24.x`** (e.g. via NVM) and **npm `11.x`**
- **Docker Engine** + **Docker Compose v2** (`docker compose`)

### 1. Initial Setup

```bash
cp .env.example .env
npm install
```

`.env` is ignored by Git, and `.env.example` contains only safe non-production placeholders for local development.

### 2. PostgreSQL Database (Docker Compose)

```bash
npm run db:up    # starts postgres:17-alpine on 127.0.0.1:5432 and waits for healthy status
npm run db:down  # stops the container without deleting data in the postgres_data volume
```

> Full data reset (removes the volume): `docker compose down -v`.

### 3. Migrations and Prisma Client

```bash
npm run prisma:migrate:deploy  # applies committed migrations to the database
npm run prisma:generate        # generates the Prisma client into apps/api/src/generated/prisma
```

The Prisma client is also generated automatically by `build`, `dev:api`, `test:api`, and `test:e2e:api`. When evolving the schema, create a new migration with:

```bash
npm --workspace=@alert-cenowy/api run prisma:migrate:dev -- --name <migration_name>
```

### 4. Starting the API

- **Development mode (watch):**
  ```bash
  npm run dev:api
  ```
- **Build and run the compiled output:**
  ```bash
  npm run build && npm --workspace=@alert-cenowy/api run start
  ```

Health endpoints (default port `3000`):

- `GET http://localhost:3000/api/health` — **liveness** (works independently of database state),
- `GET http://localhost:3000/api/health/ready` — **readiness** (`200 OK` when the database responds to `SELECT 1`; `503 Service Unavailable` when unavailable).

### 5. Tests and Quality Gate (`guardrails`)

```bash
npm run test:unit   # unit tests (shared + api, no running database required)
npm run test:e2e    # API E2E (Jest + Supertest) and Playwright E2E (Chromium)
npm run guardrails  # full gate: lint, format:check, audit, build, test:unit, test:e2e
```

`test:e2e` and full `npm run guardrails` require a running PostgreSQL container with migrations applied (`npm run db:up && npm run prisma:migrate:deploy`).

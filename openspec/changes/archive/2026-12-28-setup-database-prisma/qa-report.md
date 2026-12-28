# QA Report: PostgreSQL + Prisma Database Setup (`setup-database-prisma`)

- **Verification date:** `2026-12-28T19:49:28+01:00`
- **OpenSpec change:** `openspec/changes/setup-database-prisma/` (Stage 3)
- **Environment:**
  - OS: Linux (bash)
  - Node.js / npm: `v24.24.0` / `11.21.3`
  - Browser: Headless Chromium via `@playwright/test` (`960x320` viewport)
  - Database: PostgreSQL on `127.0.0.1:5432` (confirmed via `ss -tlnp`, migration `20261228184504_init_user_watcher`)
  - Temporary API instances (`apps/api/dist/main.js`, stopped after testing):
    - **DB online:** `http://127.0.0.1:3105` (default `.env` -> `127.0.0.1:5432`)
    - **DB offline (`ECONNREFUSED`):** `http://127.0.0.1:3106` (`DATABASE_URL="postgresql://alert_cenowy:qa_secret_token@127.0.0.1:54399/alert_cenowy?schema=public"`)
  - Environment constraint: `/var/run/docker.sock` is unavailable in the current session (before re-login after `usermod -aG docker adam`), so `docker` / `docker compose` commands were not executed.

---

## Scenario Coverage Table

| Scenario | Verdict | Evidence | Notes |
| --- | --- | --- | --- |
| **5.1** PostgreSQL container (`healthy`, loopback binding, persistent volume) and persistence after restart (`REQ-DB-01`) | **BLOCKED-ENV** (manual check pending) | `ss -tlnp`, `docker-compose.yml` | Port `127.0.0.1:5432` listens strictly on loopback (`LISTEN 127.0.0.1:5432`). Static review of `docker-compose.yml` confirmed `image: postgres:17-alpine`, `127.0.0.1:${POSTGRES_PORT:-5432}:5432`, volume `postgres_data:/var/lib/postgresql/data`, and `pg_isready` `healthcheck` (`interval: 5s`, `timeout: 5s`, `retries: 10`). **Container restart (`docker compose restart postgres`) was not executed** due to missing `/var/run/docker.sock` access in this session — task `5.1` stays `[ ]` for one-time user confirmation after re-login. |
| **5.2a** `GET /api/health` with DB online (`REQ-HEALTH-07`) | **PASS** | [01-health-ok.png](./test-evidence/01-health-ok.png) | `http://127.0.0.1:3105/api/health` -> HTTP `200`, `Content-Type: application/json; charset=utf-8`, body: `{"status":"ok","service":"alert-cenowy-api","timestamp":"2026-12-28T18:49:43.673Z","uptimeSeconds":1}`. Valid ISO 8601 `timestamp`, non-negative `uptimeSeconds`, zero console/JS errors. |
| **5.2b** `GET /api/health/ready` with DB online (`REQ-HEALTH-04`, `REQ-HEALTH-05`) | **PASS** | [02-health-ready-ok.png](./test-evidence/02-health-ready-ok.png) | `http://127.0.0.1:3105/api/health/ready` -> HTTP `200`, exact 4 keys (`database`, `service`, `status`, `timestamp`), body: `{"status":"ok","service":"alert-cenowy-api","timestamp":"2026-12-28T18:49:44.376Z","database":"up"}`. Zero console/JS errors. |
| **5.2c** `GET /api/health/ready` with DB offline / `ECONNREFUSED` (`REQ-HEALTH-06`, `REQ-DB-06`) | **PASS** | [03-health-ready-503.png](./test-evidence/03-health-ready-503.png) | `http://127.0.0.1:3106/api/health/ready` -> HTTP `503`, exact 4 keys, body: `{"status":"error","service":"alert-cenowy-api","timestamp":"2026-12-28T18:49:45.437Z","database":"down"}`. Verified no leakage of `qa_secret_token`, `54399`, `postgresql://`, `DATABASE_URL`, `stack`, `alert_cenowy`, `127.0.0.1`, or `ECONNREFUSED` in the HTTP response. API log emitted only the safe line: `WARN [PrismaService] Database readiness check failed (code: P2010)`. |
| **5.2d** `GET /api/health` with DB offline (`REQ-HEALTH-07`) | **PASS** | [04-health-ok-when-db-down.png](./test-evidence/04-health-ok-when-db-down.png) | `http://127.0.0.1:3106/api/health` -> HTTP `200`, body: `{"status":"ok","service":"alert-cenowy-api","timestamp":"2026-12-28T18:49:46.029Z","uptimeSeconds":1}`. Liveness check stayed healthy and independent of PostgreSQL outage. Zero console/JS errors. |
| **5.3** Test evidence in `test-evidence/` and `qa-report.md` | **PASS** | `openspec/changes/setup-database-prisma/test-evidence/01..04-*.png` | All 4 Chromium screenshots captured and visually verified (readable JSON, no clipping). |
| **5.4** Repository audit (`git status`, `.env.example`, `.gitignore`) (`REQ-DB-05`, `REQ-DB-06`) | **PASS** | "Repository Audit" section below | No tracked `.env`, no real secrets, `apps/api/src/generated/` properly ignored by Git. |

---

## Console, Network, and Security Observations

- **Scenarios `01`, `02`, `04`:** zero Chromium console errors or warnings, zero `pageerror` events.
- **Scenario `03` (`503 Service Unavailable`):** zero `pageerror` events; the only browser console entry is the expected message for the intentional HTTP 5xx response:
  `Failed to load resource: the server responded with a status of 503 (Service Unavailable)`.
- **Backend log (instance `3106` with unreachable DB):**
  `[PrismaService] Database readiness check failed (code: P2010)` — no password, username, host/port, `DATABASE_URL`, or stack trace.
- **Cleanup:** both temporary API instances terminated via `SIGTERM` (`ss -tlnp` confirmed ports `3105` and `3106` are free), temporary script `/tmp/qa-verify-stage3.mjs` deleted.

---

## Repository Audit (`5.4`)

- **`.gitignore`:** includes ignore rules for `.env` (line 14), `.env.local`, `.env.*.local`, and `apps/api/src/generated/` (line 34). Confirmed via `git check-ignore -v .env apps/api/src/generated/`.
- **`git status --ignored -s`:**
  - `!! .env` — local file exists and is ignored by Git.
  - `!! apps/api/src/generated/` — generated Prisma client exists locally and is ignored by Git.
  - `?? .env.example` — contains only safe local placeholders (`POSTGRES_PASSWORD=change_me_local_only`, `DATABASE_URL` with the same placeholder on `127.0.0.1:5432`).
- **`git ls-files`:** no tracked `.env` files or `generated/` directories.
- **`docker-compose.yml`:** no hardcoded production secrets (defaults use `${POSTGRES_PASSWORD:-change_me_local_only}`), port bound only to `127.0.0.1:${POSTGRES_PORT:-5432}:5432`, named volume `postgres_data`, `pg_isready` `healthcheck`.
- **`git status -s`:** no leftover temporary QA scripts in the repo; changes stay within `setup-database-prisma` scope (plus `test-evidence/` and this report).
- **Functional / UX / a11y / security defects found:** none.

---

## Final QA Verdict

**PASS** *(with environment note for task `5.1`)*

All scenarios verifiable in this session (`5.2`, `5.3`, `5.4`) passed with zero defects and zero secret leakage in HTTP responses or logs. Task **5.1** (PostgreSQL container restart and persistence check) remains `[ ]` (`BLOCKED-ENV`) in `tasks.md` for one-time user confirmation in a new session with the `docker` group active:

```bash
docker compose ps
docker compose restart postgres
docker compose ps
```

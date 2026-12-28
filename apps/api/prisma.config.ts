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

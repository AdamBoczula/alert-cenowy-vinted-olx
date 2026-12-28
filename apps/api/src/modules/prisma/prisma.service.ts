import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import { PrismaClient } from '../../generated/prisma/client';

const DEFAULT_POOL_MAX = 5;
const DEFAULT_TIMEOUT_MS = 2000;
const SAFE_ERROR_CODE_PATTERN = /^[A-Z0-9_]+$/;

function createUnconfiguredAdapter(): PrismaPg {
  return {
    provider: 'postgres',
    adapterName: 'unconfigured',
    connect: () => Promise.reject(new Error('Database is not configured')),
  } as unknown as PrismaPg;
}

function extractSafeErrorCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null || !('code' in error)) {
    return undefined;
  }

  const { code } = error as { code?: unknown };
  if (typeof code === 'string' && SAFE_ERROR_CODE_PATTERN.test(code)) {
    return code;
  }

  return undefined;
}

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PrismaService.name);
  private readonly pool: Pool | null;
  private readonly isConfigured: boolean;

  constructor(configService: ConfigService) {
    const rawUrl = configService.get<string>('DATABASE_URL');
    const connectionString = rawUrl?.trim();

    if (!connectionString) {
      super({ adapter: createUnconfiguredAdapter() });
      this.pool = null;
      this.isConfigured = false;
      this.logger.warn(
        'DATABASE_URL is not configured; database readiness checks will report down',
      );
      return;
    }

    const pool = new Pool({
      connectionString,
      max: DEFAULT_POOL_MAX,
      connectionTimeoutMillis: DEFAULT_TIMEOUT_MS,
      query_timeout: DEFAULT_TIMEOUT_MS,
    });
    const adapter = new PrismaPg(pool);

    super({ adapter });
    this.pool = pool;
    this.isConfigured = true;
    this.pool.on('error', () =>
      this.logger.error('Unexpected idle PostgreSQL pool error'),
    );
  }

  onModuleInit(): void {
    // Intentionally empty: the connection opens lazily on the first query
    // so API startup and liveness GET /api/health do not depend on database availability.
  }

  async onModuleDestroy(): Promise<void> {
    if (this.isConfigured) {
      await this.$disconnect();
    }

    if (this.pool) {
      await this.pool.end();
    }
  }

  async checkReadiness(timeoutMs = DEFAULT_TIMEOUT_MS): Promise<boolean> {
    if (!this.isConfigured) {
      return false;
    }

    let timeoutId: NodeJS.Timeout | undefined;
    const timeoutPromise = new Promise<never>((_, reject) => {
      timeoutId = setTimeout(() => {
        reject(
          Object.assign(new Error('Readiness timeout'), { code: 'TIMEOUT' }),
        );
      }, timeoutMs);
    });

    try {
      await Promise.race([this.$queryRaw`SELECT 1`, timeoutPromise]);
      return true;
    } catch (error) {
      const code = extractSafeErrorCode(error);
      this.logger.warn(
        code
          ? `Database readiness check failed (code: ${code})`
          : 'Database readiness check failed',
      );
      return false;
    } finally {
      if (timeoutId !== undefined) {
        clearTimeout(timeoutId);
      }
    }
  }
}

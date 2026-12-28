import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Pool } from 'pg';
import { PrismaService } from './prisma.service';

const FAKE_DATABASE_URL =
  'postgresql://secret_user:super_secret_password@127.0.0.1:5432/alert_cenowy';

function createConfigService(databaseUrl?: string): ConfigService {
  return {
    get: jest.fn((key: string) =>
      key === 'DATABASE_URL' ? databaseUrl : undefined,
    ),
  } as unknown as ConfigService;
}

function spyPoolEnd(): jest.SpyInstance<Promise<void>, []> {
  const proto = Pool.prototype as unknown as { end: () => Promise<void> };
  return jest.spyOn(proto, 'end').mockResolvedValue(undefined);
}

describe('PrismaService', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('does not throw when DATABASE_URL is missing and returns false on checkReadiness', async () => {
    const warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    const service = new PrismaService(createConfigService(undefined));
    const queryRawSpy = jest.spyOn(service, '$queryRaw');
    const disconnectSpy = jest
      .spyOn(service, '$disconnect')
      .mockResolvedValue();

    expect(() => service.onModuleInit()).not.toThrow();
    await expect(service.checkReadiness()).resolves.toBe(false);
    expect(queryRawSpy).not.toHaveBeenCalled();

    await service.onModuleDestroy();
    expect(disconnectSpy).not.toHaveBeenCalled();

    const logged = warnSpy.mock.calls.flat().join(' ');
    expect(logged).toContain('DATABASE_URL');
    expect(logged).not.toContain('postgresql://');
    expect(logged).not.toContain('password');
  });

  it('returns true on checkReadiness when $queryRaw succeeds', async () => {
    const service = new PrismaService(createConfigService(FAKE_DATABASE_URL));
    const queryRawSpy = jest
      .spyOn(service, '$queryRaw')
      .mockResolvedValue([{ '?column?': 1 }]);
    const disconnectSpy = jest
      .spyOn(service, '$disconnect')
      .mockResolvedValue();
    const poolEndSpy = spyPoolEnd();

    try {
      service.onModuleInit();
      expect(queryRawSpy).not.toHaveBeenCalled();

      await expect(service.checkReadiness()).resolves.toBe(true);
      expect(queryRawSpy).toHaveBeenCalledTimes(1);
    } finally {
      await service.onModuleDestroy();
    }

    expect(disconnectSpy).toHaveBeenCalledTimes(1);
    expect(poolEndSpy).toHaveBeenCalledTimes(1);
  });

  it('returns false and does not leak secrets when $queryRaw rejects', async () => {
    const warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    const service = new PrismaService(createConfigService(FAKE_DATABASE_URL));
    const driverError = Object.assign(
      new Error(`Connection failed for ${FAKE_DATABASE_URL}`),
      { code: 'ECONNREFUSED' },
    );

    jest.spyOn(service, '$queryRaw').mockRejectedValue(driverError);
    jest.spyOn(service, '$disconnect').mockResolvedValue();
    spyPoolEnd();

    try {
      await expect(service.checkReadiness()).resolves.toBe(false);
    } finally {
      await service.onModuleDestroy();
    }

    expect(warnSpy).toHaveBeenCalledTimes(1);
    const logged = warnSpy.mock.calls.flat().join(' ');
    expect(logged).toContain('ECONNREFUSED');
    expect(logged).not.toContain('super_secret_password');
    expect(logged).not.toContain('secret_user');
    expect(logged).not.toContain('postgresql://');
    expect(logged).not.toContain(FAKE_DATABASE_URL);
  });

  it('returns false on timeout and clears timer', async () => {
    jest.useFakeTimers();
    const clearTimeoutSpy = jest.spyOn(global, 'clearTimeout');
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();

    const service = new PrismaService(createConfigService(FAKE_DATABASE_URL));
    jest.spyOn(service, '$queryRaw').mockImplementation(
      () =>
        new Promise(() => {
          // Simulate a hung database query
        }) as ReturnType<PrismaService['$queryRaw']>,
    );
    jest.spyOn(service, '$disconnect').mockResolvedValue();
    spyPoolEnd();

    try {
      const readinessPromise = service.checkReadiness(50);
      jest.advanceTimersByTime(50);

      await expect(readinessPromise).resolves.toBe(false);
      expect(clearTimeoutSpy).toHaveBeenCalled();
    } finally {
      await service.onModuleDestroy();
    }
  });

  it('logs pool idle errors without crashing', async () => {
    const errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    const poolOnSpy = jest.spyOn(Pool.prototype, 'on');
    const service = new PrismaService(createConfigService(FAKE_DATABASE_URL));
    jest.spyOn(service, '$disconnect').mockResolvedValue();
    spyPoolEnd();

    const errorCall = poolOnSpy.mock.calls.find(([event]) => event === 'error');
    expect(errorCall).toBeDefined();

    const handler = errorCall?.[1] as (err: Error) => void;
    handler(new Error(`Idle error with ${FAKE_DATABASE_URL}`));

    expect(errorSpy).toHaveBeenCalledWith(
      'Unexpected idle PostgreSQL pool error',
    );

    await service.onModuleDestroy();
  });

  it('uses isolated Pool instances per PrismaService instance', async () => {
    const first = new PrismaService(createConfigService(FAKE_DATABASE_URL));
    const second = new PrismaService(createConfigService(FAKE_DATABASE_URL));

    const firstDisconnect = jest
      .spyOn(first, '$disconnect')
      .mockResolvedValue();
    const secondDisconnect = jest
      .spyOn(second, '$disconnect')
      .mockResolvedValue();
    const poolEndSpy = spyPoolEnd();

    await first.onModuleDestroy();
    expect(firstDisconnect).toHaveBeenCalledTimes(1);
    expect(poolEndSpy).toHaveBeenCalledTimes(1);
    expect(secondDisconnect).not.toHaveBeenCalled();

    await second.onModuleDestroy();
    expect(secondDisconnect).toHaveBeenCalledTimes(1);
    expect(poolEndSpy).toHaveBeenCalledTimes(2);
  });
});

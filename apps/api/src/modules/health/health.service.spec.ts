import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { HealthService } from './health.service';

describe('HealthService', () => {
  let healthService: HealthService;
  let prismaService: { checkReadiness: jest.Mock<Promise<boolean>, []> };

  beforeEach(async () => {
    prismaService = {
      checkReadiness: jest.fn<Promise<boolean>, []>(),
    };

    const moduleRef: TestingModule = await Test.createTestingModule({
      providers: [
        HealthService,
        { provide: PrismaService, useValue: prismaService },
      ],
    }).compile();

    healthService = moduleRef.get<HealthService>(HealthService);
  });

  it('getHealth returns ok payload without calling PrismaService', () => {
    const result = healthService.getHealth();

    expect(result.status).toBe('ok');
    expect(result.service).toBe('alert-cenowy-api');
    expect(typeof result.uptimeSeconds).toBe('number');
    expect(result.uptimeSeconds).toBeGreaterThanOrEqual(0);
    expect(Number.isNaN(Date.parse(result.timestamp))).toBe(false);
    expect(prismaService.checkReadiness).not.toHaveBeenCalled();
  });

  it('getReadiness returns ok/up when database is reachable', async () => {
    prismaService.checkReadiness.mockResolvedValue(true);

    const result = await healthService.getReadiness();

    expect(result.status).toBe('ok');
    expect(result.service).toBe('alert-cenowy-api');
    expect(result.database).toBe('up');
    expect(Number.isNaN(Date.parse(result.timestamp))).toBe(false);
    expect(prismaService.checkReadiness).toHaveBeenCalledTimes(1);
  });

  it('getReadiness returns error/down when database is unreachable', async () => {
    prismaService.checkReadiness.mockResolvedValue(false);

    const result = await healthService.getReadiness();

    expect(result.status).toBe('error');
    expect(result.service).toBe('alert-cenowy-api');
    expect(result.database).toBe('down');
    expect(Number.isNaN(Date.parse(result.timestamp))).toBe(false);
    expect(prismaService.checkReadiness).toHaveBeenCalledTimes(1);
  });
});

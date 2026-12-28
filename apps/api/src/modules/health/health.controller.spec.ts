import { ServiceUnavailableException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { HealthResponse, ReadinessResponse } from '@alert-cenowy/shared';
import { HealthController } from './health.controller';
import { HealthService } from './health.service';

describe('HealthController', () => {
  let healthController: HealthController;
  let healthService: {
    getHealth: jest.Mock<HealthResponse, []>;
    getReadiness: jest.Mock<Promise<ReadinessResponse>, []>;
  };

  beforeEach(async () => {
    healthService = {
      getHealth: jest.fn<HealthResponse, []>(),
      getReadiness: jest.fn<Promise<ReadinessResponse>, []>(),
    };

    const moduleRef: TestingModule = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [{ provide: HealthService, useValue: healthService }],
    }).compile();

    healthController = moduleRef.get<HealthController>(HealthController);
  });

  it('getHealth delegates to HealthService', () => {
    const payload: HealthResponse = {
      status: 'ok',
      service: 'alert-cenowy-api',
      timestamp: '2026-12-28T18:30:00.000Z',
      uptimeSeconds: 42,
    };
    healthService.getHealth.mockReturnValue(payload);

    expect(healthController.getHealth()).toEqual(payload);
    expect(healthService.getHealth).toHaveBeenCalledTimes(1);
  });

  it('getReadiness returns ok/up payload when ready', async () => {
    const payload: ReadinessResponse = {
      status: 'ok',
      service: 'alert-cenowy-api',
      timestamp: '2026-12-28T18:30:00.000Z',
      database: 'up',
    };
    healthService.getReadiness.mockResolvedValue(payload);

    await expect(healthController.getReadiness()).resolves.toEqual(payload);
  });

  it('getReadiness throws ServiceUnavailableException with exact payload when down', async () => {
    const payload: ReadinessResponse = {
      status: 'error',
      service: 'alert-cenowy-api',
      timestamp: '2026-12-28T18:30:00.000Z',
      database: 'down',
    };
    healthService.getReadiness.mockResolvedValue(payload);

    await expect(healthController.getReadiness()).rejects.toThrow(
      ServiceUnavailableException,
    );

    try {
      await healthController.getReadiness();
    } catch (error) {
      expect(error).toBeInstanceOf(ServiceUnavailableException);
      expect((error as ServiceUnavailableException).getResponse()).toEqual(
        payload,
      );
    }
  });
});

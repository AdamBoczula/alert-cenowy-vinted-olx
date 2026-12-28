import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { HealthResponse, ReadinessResponse } from '@alert-cenowy/shared';
import { HealthService } from './health.service';

@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get()
  getHealth(): HealthResponse {
    return this.healthService.getHealth();
  }

  @Get('ready')
  async getReadiness(): Promise<ReadinessResponse> {
    const readiness = await this.healthService.getReadiness();

    if (readiness.status === 'error') {
      throw new ServiceUnavailableException(readiness);
    }

    return readiness;
  }
}

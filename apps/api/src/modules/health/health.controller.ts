import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { HealthResponse, ReadinessResponse } from '@alert-cenowy/shared';
import {
  HealthResponseDto,
  ReadinessResponseDto,
} from './dto/health-response.dto';
import { HealthService } from './health.service';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get()
  @ApiOperation({
    summary: 'Check API process liveness',
    description:
      'Public endpoint returning the NestJS process status and uptime.',
  })
  @ApiOkResponse({
    description: 'API process is running properly.',
    type: HealthResponseDto,
  })
  getHealth(): HealthResponse {
    return this.healthService.getHealth();
  }

  @Get('ready')
  @ApiOperation({
    summary: 'Check API and database readiness',
    description: 'Public endpoint verifying PostgreSQL database connectivity.',
  })
  @ApiOkResponse({
    description: 'API is ready — database connection is up.',
    type: ReadinessResponseDto,
  })
  @ApiResponse({
    status: 503,
    description: 'API is not ready — database is unavailable (down).',
    type: ReadinessResponseDto,
    example: {
      status: 'error',
      service: 'alert-cenowy-api',
      timestamp: '2026-12-28T18:30:00.000Z',
      database: 'down',
    },
  })
  async getReadiness(): Promise<ReadinessResponse> {
    const readiness = await this.healthService.getReadiness();

    if (readiness.status === 'error') {
      throw new ServiceUnavailableException(readiness);
    }

    return readiness;
  }
}

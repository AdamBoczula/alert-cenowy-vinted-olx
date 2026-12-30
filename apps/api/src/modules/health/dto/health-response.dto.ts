import { ApiProperty } from '@nestjs/swagger';
import type {
  DatabaseStatus,
  HealthResponse,
  ReadinessResponse,
} from '@alert-cenowy/shared';

export class HealthResponseDto implements HealthResponse {
  @ApiProperty({
    enum: ['ok'],
    description: 'API process health status',
    example: 'ok',
  })
  status: 'ok';

  @ApiProperty({
    type: String,
    description: 'Service name',
    example: 'alert-cenowy-api',
  })
  service: string;

  @ApiProperty({
    type: String,
    format: 'date-time',
    description: 'Response timestamp in ISO 8601 format',
    example: '2026-12-28T18:30:00.000Z',
  })
  timestamp: string;

  @ApiProperty({
    type: Number,
    minimum: 0,
    description: 'Process uptime in seconds',
    example: 42,
  })
  uptimeSeconds: number;
}

export class ReadinessResponseDto implements ReadinessResponse {
  @ApiProperty({
    enum: ['ok', 'error'],
    description: 'Service readiness status including database connectivity',
    example: 'ok',
  })
  status: 'ok' | 'error';

  @ApiProperty({
    type: String,
    description: 'Service name',
    example: 'alert-cenowy-api',
  })
  service: string;

  @ApiProperty({
    type: String,
    format: 'date-time',
    description: 'Readiness check timestamp in ISO 8601 format',
    example: '2026-12-28T18:30:00.000Z',
  })
  timestamp: string;

  @ApiProperty({
    enum: ['up', 'down'],
    description: 'PostgreSQL connection status',
    example: 'up',
  })
  database: DatabaseStatus;
}

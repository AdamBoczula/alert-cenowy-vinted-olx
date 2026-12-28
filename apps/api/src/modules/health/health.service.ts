import { Injectable } from '@nestjs/common';
import { HealthResponse, ReadinessResponse } from '@alert-cenowy/shared';
import { PrismaService } from '../prisma/prisma.service';

const SERVICE_NAME = 'alert-cenowy-api';

@Injectable()
export class HealthService {
  constructor(private readonly prismaService: PrismaService) {}

  getHealth(): HealthResponse {
    return {
      status: 'ok',
      service: SERVICE_NAME,
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
    };
  }

  async getReadiness(): Promise<ReadinessResponse> {
    const isDatabaseUp = await this.prismaService.checkReadiness();

    return {
      status: isDatabaseUp ? 'ok' : 'error',
      service: SERVICE_NAME,
      timestamp: new Date().toISOString(),
      database: isDatabaseUp ? 'up' : 'down',
    };
  }
}

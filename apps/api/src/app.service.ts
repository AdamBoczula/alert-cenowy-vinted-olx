import { Injectable } from '@nestjs/common';
import { HealthResponse } from '@alert-cenowy/shared';

@Injectable()
export class AppService {
  getHealth(): HealthResponse {
    return {
      status: 'ok',
      service: 'alert-cenowy-api',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
    };
  }
}

import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { validateAuthEnv } from './modules/auth/auth.config';
import { AuthModule } from './modules/auth/auth.module';
import { HealthModule } from './modules/health/health.module';
import { PrismaModule } from './modules/prisma/prisma.module';
import { WatchersModule } from './modules/watchers/watchers.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '../../.env'],
      validate: validateAuthEnv,
    }),
    PrismaModule,
    HealthModule,
    AuthModule,
    WatchersModule,
  ],
})
export class AppModule {}

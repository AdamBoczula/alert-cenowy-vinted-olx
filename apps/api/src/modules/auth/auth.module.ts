import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { AUTH_CONFIG, type AuthConfig, getAuthConfig } from './auth.config';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { PasswordService } from './password.service';
import { TokenService } from './token.service';

@Module({
  imports: [JwtModule.register({})],
  controllers: [AuthController],
  providers: [
    {
      provide: AUTH_CONFIG,
      inject: [ConfigService],
      useFactory: (configService: ConfigService): AuthConfig =>
        getAuthConfig(configService),
    },
    AuthService,
    PasswordService,
    TokenService,
    JwtAuthGuard,
  ],
  exports: [JwtAuthGuard, TokenService, AUTH_CONFIG],
})
export class AuthModule {}

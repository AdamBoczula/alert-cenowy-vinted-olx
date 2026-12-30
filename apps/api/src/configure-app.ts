import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import cookieParser from 'cookie-parser';
import {
  AUTH_CONFIG,
  type AuthConfig,
  getAuthConfig,
} from './modules/auth/auth.config';

export function configureApp(app: INestApplication): void {
  let authConfig: AuthConfig;
  try {
    authConfig = app.get<AuthConfig>(AUTH_CONFIG);
  } catch {
    authConfig = getAuthConfig(app.get(ConfigService));
  }

  app.setGlobalPrefix('api');
  app.use(cookieParser());
  app.enableCors({
    origin: authConfig.corsOrigins,
    credentials: true,
  });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
}

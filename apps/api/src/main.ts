import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureApp } from './configure-app';
import { setupSwagger } from './swagger';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  configureApp(app);
  const swaggerEnabled = setupSwagger(app);

  const port = Number(process.env.PORT || 3000);
  await app.listen(port);
  console.log(`Alert Cenowy API działa na http://localhost:${port}/api/health`);
  if (swaggerEnabled) {
    console.log(
      `Dokumentacja Swagger UI dostępna na http://localhost:${port}/api/docs`,
    );
  }
}

void bootstrap();

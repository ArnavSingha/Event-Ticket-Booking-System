import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { configureApp } from './app.setup';
import { resolveServerPort, resolveTrustProxy } from './common/config/env.util';
import { StructuredLogger } from './common/logger/structured-logger.service';

async function bootstrap(): Promise<void> {
  const logger = new StructuredLogger();
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { logger });
  const configService = app.get(ConfigService);
  const port = resolveServerPort(configService);
  const trustProxy = resolveTrustProxy(configService);
  const corsOrigin = configService.get<string>('CORS_ORIGIN') ?? 'http://localhost:5173';

  app.set('trust proxy', trustProxy);
  configureApp(app, corsOrigin);
  await app.listen(port);
  Logger.log(`API listening on http://localhost:${port}/api`, 'Bootstrap');
}

void bootstrap();

import { INestApplication, ValidationPipe } from '@nestjs/common';
import helmet from 'helmet';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';

export function configureApp(app: INestApplication, corsOrigin = 'http://localhost:5173'): void {
  app.use(helmet());

  const trimmed = corsOrigin.trim();
  if (trimmed === '*') {
    app.enableCors({
      origin: '*',
      credentials: false,
    });
  } else {
    const origins = trimmed
      .split(',')
      .map((value) => value.trim())
      .filter(Boolean);

    app.enableCors({
      origin: origins,
      credentials: true,
    });
  }

  app.setGlobalPrefix('api');

  app.useGlobalFilters(new AllExceptionsFilter());

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
}

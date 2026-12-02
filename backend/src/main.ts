import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import type { Request, Response, NextFunction } from 'express';
import { corsOrigin } from './config/browser-origin';
import { AppModule } from './app.module';
import { ValidationPipe } from '@nestjs/common';
import { setupApiDocumentation } from './documentation/setup';
import {
  OperationalLogs,
  reportStartupFailure,
} from './libs/operational-logs/operational-logs.service';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    abortOnError: false,
  });
  app.disable('x-powered-by');
  if (process.env.TRUST_LOOPBACK_PROXY === 'true')
    app.set('trust proxy', 'loopback');
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    if (req.path.startsWith('/api/v1/'))
      res.setHeader('Cache-Control', 'private, no-store');
    next();
  });

  app.enableCors({
    origin: corsOrigin,
    credentials: true,
  });

  app.enableShutdownHooks();

  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
    }),
  );

  setupApiDocumentation(app);
  await app.listen(
    process.env.PORT ?? 3334,
    process.env.HOST ??
      (process.env.NODE_ENV === 'production' ||
      process.env.TRUST_LOOPBACK_PROXY === 'true'
        ? '127.0.0.1'
        : '0.0.0.0'),
  );
  app.get(OperationalLogs).record('info', 'server.started', 'server');
}
void bootstrap().catch((error: unknown) => {
  reportStartupFailure(error);
  process.exit(1);
});

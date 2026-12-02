import {
  ArgumentsHost,
  Catch,
  HttpException,
  Injectable,
  NestMiddleware,
} from '@nestjs/common';
import { BaseExceptionFilter, HttpAdapterHost } from '@nestjs/core';
import type { NextFunction, Request, Response } from 'express';
import { performance } from 'node:perf_hooks';
import {
  operationalErrorCode,
  OperationalLogs,
} from './operational-logs.service';

const slowRequestMs = 2000;

@Injectable()
export class OperationalHttpMiddleware implements NestMiddleware {
  constructor(private readonly logs: OperationalLogs) {}

  use(req: Request, res: Response, next: NextFunction) {
    const started = performance.now();
    res.locals.operationalHttp = true;
    const report = (aborted: boolean) => {
      const route = req.route?.path;
      const durationMs = Math.round(performance.now() - started);
      const status = res.statusCode;
      const details = {
        method: req.method,
        route: typeof route === 'string' ? route : undefined,
        durationMs,
      };
      if (aborted) this.logs.record('warn', 'http.aborted', 'http', details);
      else if (status >= 500)
        this.logs.record('error', 'http.failed', 'http', {
          ...details,
          status,
          errorCode: res.locals.operationalErrorCode,
        });
      else if (status === 429 || status === 403)
        this.logs.record('warn', 'http.rejected', 'http', {
          ...details,
          status,
        });
      else if (status < 400 && durationMs >= slowRequestMs)
        this.logs.record('warn', 'http.slow', 'http', { ...details, status });
    };

    res.once('finish', () => report(false));
    res.once('close', () => {
      if (!res.writableFinished) report(true);
    });
    next();
  }
}

@Catch()
export class OperationalHttpExceptionFilter extends BaseExceptionFilter {
  constructor(adapter: HttpAdapterHost) {
    super(adapter.httpAdapter);
  }

  override catch(exception: unknown, host: ArgumentsHost) {
    const { locals } = host.switchToHttp().getResponse<Response>();
    if (!locals.operationalHttp) return super.catch(exception, host);

    if (exception instanceof HttpException) {
      if (exception.getStatus() >= 500)
        locals.operationalErrorCode = exception.cause
          ? operationalErrorCode(exception.cause)
          : 'http_exception';
      return super.catch(exception, host);
    }

    // Keep Nest's HTTP response semantics and avoid printing the raw error.
    const httpError = this.isHttpError(exception) ? exception : undefined;
    const status = httpError?.statusCode ?? 500;
    const message = httpError
      ? this.getHttpErrorMessage(httpError)
      : 'Internal server error';
    if (status >= 500)
      locals.operationalErrorCode = operationalErrorCode(exception);
    return super.catch(
      new HttpException({ statusCode: status, message }, status),
      host,
    );
  }
}

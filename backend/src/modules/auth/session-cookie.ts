import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UseGuards,
  applyDecorators,
} from '@nestjs/common';
import { ApiHeader, ApiOperation } from '@nestjs/swagger';
import type { CookieOptions, Request, Response } from 'express';
import { allowsBrowserOrigin } from '../../config/browser-origin';

function cookieName() {
  return process.env.NODE_ENV === 'production'
    ? '__Secure-batgram-refresh'
    : 'batgram-refresh';
}

function cookieOptions(): CookieOptions {
  return {
    path: '/api/v1/auth',
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
  };
}

export function readRefreshCookie(req: Request) {
  const prefix = cookieName() + '=';
  const values = (req.headers.cookie ?? '')
    .split(';')
    .map((part) => part.trim())
    .filter((part) => part.startsWith(prefix));
  const token = values.length === 1 ? values[0].slice(prefix.length) : '';
  return /^[\w-]{43}$/.test(token) ? token : undefined;
}

export function writeRefreshCookie(
  res: Response,
  session: {
    accessToken: string;
    sessionId: string;
    refreshToken: string;
    expiresAt: Date;
  },
) {
  res.clearCookie('token', { path: '/' });
  res.cookie(cookieName(), session.refreshToken, {
    ...cookieOptions(),
    expires: session.expiresAt,
  });
  return { accessToken: session.accessToken, sessionId: session.sessionId };
}

export function clearRefreshCookie(res: Response) {
  res.clearCookie('token', { path: '/' });
  res.clearCookie(cookieName(), cookieOptions());
}

@Injectable()
class SessionRequestGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest<Request>();
    if (
      !allowsBrowserOrigin(req.headers.origin) ||
      req.get('X-Batgram-Session') !== '1'
    )
      throw new ForbiddenException(
        'Session request origin or header is invalid.',
      );
    return true;
  }
}

export function BrowserSessionRequest() {
  return applyDecorators(
    UseGuards(SessionRequestGuard),
    ApiHeader({
      name: 'X-Batgram-Session',
      required: true,
      description: 'Send 1 on cookie-backed session requests.',
    }),
  );
}

export function DocumentRefreshCookie() {
  return applyDecorators(
    ApiOperation({
      description:
        'Uses the HttpOnly refresh cookie and an optional X-Session-Id to bind the request to the current session.',
    }),
    ApiHeader({
      name: 'X-Session-Id',
      required: false,
      description: 'Session ID from sign-in or refresh, when known.',
    }),
  );
}

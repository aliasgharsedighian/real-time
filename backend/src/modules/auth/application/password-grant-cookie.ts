import type { CookieOptions, Response } from 'express';

const secure = () => process.env.NODE_ENV === 'production';
const name = () => secure() ? '__Secure-batgram-password-grant' : 'batgram-password-grant';

function options(): CookieOptions {
  return { path: '/api/v1/auth/phone/password/complete', httpOnly: true, secure: secure(), sameSite: 'strict' };
}

export function readPasswordGrant(cookie = '') {
  const prefix = name() + '=';
  const matches = cookie.split(';').map((part) => part.trim()).filter((part) => part.startsWith(prefix));
  const secret = matches.length === 1 ? matches[0].slice(prefix.length) : '';
  return /^[\w-]{43}$/.test(secret) ? secret : undefined;
}

export function writePasswordGrant(res: Response, secret: string, expires: Date) {
  res.cookie(name(), secret, { ...options(), expires });
}

export function clearPasswordGrant(res: Response) {
  res.clearCookie(name(), options());
}

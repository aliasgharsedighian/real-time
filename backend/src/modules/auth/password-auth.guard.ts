import { CanActivate, GoneException, Injectable } from '@nestjs/common';

@Injectable()
export class PasswordAuthDisabledGuard implements CanActivate {
  canActivate(): boolean {
    throw new GoneException('Use phone verification to sign in.');
  }
}

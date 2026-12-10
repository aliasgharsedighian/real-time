import { Transform } from 'class-transformer';
import { Matches } from 'class-validator';

export class FindUserByUsernameRequestDto {
  @Transform(({ value }) => typeof value === 'string' ? value.trim().replace(/^@/, '').toLowerCase() : value)
  @Matches(/^[a-z0-9_]{3,32}$/i, { message: 'Enter 3–32 username characters.' })
  readonly search: string;
}

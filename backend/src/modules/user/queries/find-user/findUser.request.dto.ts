import { Transform } from 'class-transformer';
import { IsString, Matches, MaxLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export const usernameSearchPattern = /^@?[A-Za-z0-9_]{3,32}$/;
export const nameSearchPattern = /^(?=(?:[^\p{L}\p{N}]*[\p{L}\p{N}]){3})[^@\p{Cc}]+$/u;

export class FindUserRequestDto {
  @ApiProperty({
    description: 'First name, last name, full name, or literal username fragment. Use @ to search usernames only.',
    minLength: 3,
    maxLength: 161,
    example: 'Sara Ahmadi',
  })
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString()
  @MaxLength(161)
  @Matches(new RegExp(`${usernameSearchPattern.source}|${nameSearchPattern.source}`, 'u'), {
    message: 'Enter at least 3 letters or numbers for a name, or 3–32 username characters.',
  })
  readonly search: string;
}

import { Transform } from 'class-transformer';
import { IsOptional, IsString, Length, Matches, MaxLength } from 'class-validator';

export const usernamePattern = /^[a-z0-9_]{3,32}$/;
const trim = ({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value;

export class CompleteProfileDto {
  @Transform(trim)
  @IsString()
  @Length(1, 80)
  @Matches(/^[^\x00-\x1f\x7f]+$/u)
  firstname: string;

  @Transform(trim)
  @IsString()
  @Length(1, 80)
  @Matches(/^[^\x00-\x1f\x7f]+$/u)
  lastname: string;

  @Transform(({ value }) => typeof value === 'string' ? value.trim().toLowerCase() : value)
  @Matches(usernamePattern, { message: 'Username must be 3–32 letters, numbers, or underscores.' })
  username: string;

  @IsOptional()
  @Matches(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/, { message: 'Use YYYY-MM-DD for your date of birth.' })
  birthDate?: string | null;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  @Matches(/^[^\0]*$/u)
  bio?: string | null;
}

export function profileComplete(user: { username: string | null; profile: {
  firstname: string | null;
  lastname: string | null;
} | null }) {
  return !!user.username && usernamePattern.test(user.username) &&
    Boolean(user.profile?.firstname?.trim() && user.profile.lastname?.trim());
}

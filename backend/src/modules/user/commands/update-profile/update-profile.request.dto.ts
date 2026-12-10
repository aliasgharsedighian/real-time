import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional, IsString, Length, Matches, ValidateIf } from 'class-validator';

export class UpdateUserRequestDto {
  @IsOptional()
  @IsBoolean()
  showLastSeen?: boolean;

  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value)
  @Length(1, 80)
  @Matches(/^[^\x00-\x1f\x7f]+$/u)
  firstname?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value)
  @Length(1, 80)
  @Matches(/^[^\x00-\x1f\x7f]+$/u)
  lastname?: string;

  @IsOptional()
  @IsString()
  address?: string;
}

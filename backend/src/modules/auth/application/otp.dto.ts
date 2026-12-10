import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, IsUUID, Length, Matches } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { normalizeDigits } from './phone-number';

export class MobileNumberDto {
  @ApiProperty({ example: '09036070804', pattern: '^09[0-9]{9}$' })
  @Transform(({ value }) => typeof value === 'string' ? normalizeDigits(value) : value)
  @Matches(/^09[0-9]{9}$/, { message: 'Enter an 11-digit mobile number starting with 09.' })
  mobileNumber: string;
}

export class RequestOtpDto extends MobileNumberDto {
  @IsOptional()
  @IsIn(['login', 'reset'])
  intent?: 'login' | 'reset';
}

export class VerifyOtpDto extends MobileNumberDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('4')
  challengeId: string;

  @ApiProperty({ example: '012345', pattern: '^[0-9]{6}$' })
  @Transform(({ value }) => typeof value === 'string' ? normalizeDigits(value) : value)
  @Matches(/^[0-9]{6}$/, { message: 'Enter the six-digit verification code.' })
  code: string;
}

export class PhonePasswordDto extends MobileNumberDto {
  @IsString()
  @Length(8, 128)
  password: string;
}

class NewPasswordDto {
  @IsString()
  @Length(8, 128)
  password: string;

  @IsString()
  @Length(8, 128)
  confirmPassword: string;
}

export class CompletePhonePasswordDto extends NewPasswordDto {
  @IsUUID('4')
  grantId: string;
}

export class ChangePasswordDto extends NewPasswordDto {
  @IsString()
  @Length(8, 128)
  currentPassword: string;
}

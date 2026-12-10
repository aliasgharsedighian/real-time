import { Transform } from 'class-transformer';
import { IsUUID, Matches } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { normalizeDigits } from './phone-number';

export class RequestOtpDto {
  @ApiProperty({ example: '09036070804', pattern: '^09[0-9]{9}$' })
  @Transform(({ value }) => typeof value === 'string' ? normalizeDigits(value) : value)
  @Matches(/^09[0-9]{9}$/, { message: 'Enter an 11-digit mobile number starting with 09.' })
  mobileNumber: string;
}

export class VerifyOtpDto extends RequestOtpDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('4')
  challengeId: string;

  @ApiProperty({ example: '012345', pattern: '^[0-9]{6}$' })
  @Transform(({ value }) => typeof value === 'string' ? normalizeDigits(value) : value)
  @Matches(/^[0-9]{6}$/, { message: 'Enter the six-digit verification code.' })
  code: string;
}

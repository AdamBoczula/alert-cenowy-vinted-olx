import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsNotEmpty, IsString, MaxLength } from 'class-validator';
import {
  AUTH_EMAIL_MAX_LENGTH,
  AUTH_PASSWORD_MAX_LENGTH,
  type LoginRequest,
} from '@alert-cenowy/shared';

export class LoginDto implements LoginRequest {
  @ApiProperty({
    type: String,
    format: 'email',
    maxLength: AUTH_EMAIL_MAX_LENGTH,
    description: 'User email address (normalized via trim() and toLowerCase())',
    example: 'user@example.com',
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  @MaxLength(AUTH_EMAIL_MAX_LENGTH)
  email: string;

  @ApiProperty({
    type: String,
    format: 'password',
    minLength: 1,
    maxLength: AUTH_PASSWORD_MAX_LENGTH,
    description: 'User password (non-empty, max 128 characters, not trimmed)',
    example: 'StrongPassword123',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(AUTH_PASSWORD_MAX_LENGTH)
  password: string;
}

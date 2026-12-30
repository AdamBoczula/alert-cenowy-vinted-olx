import { ApiProperty } from '@nestjs/swagger';
import type { AuthResponse, AuthUser } from '@alert-cenowy/shared';

export class AuthUserDto implements AuthUser {
  @ApiProperty({
    type: String,
    format: 'uuid',
    description: 'User UUID identifier',
    example: '11111111-1111-4111-8111-111111111111',
  })
  id: string;

  @ApiProperty({
    type: String,
    format: 'email',
    description: 'Normalized user email address',
    example: 'user@example.com',
  })
  email: string;

  @ApiProperty({
    type: String,
    format: 'date-time',
    description: 'Account creation timestamp in ISO 8601 format',
    example: '2026-12-28T18:30:00.000Z',
  })
  createdAt: string;
}

export class AuthResponseDto implements AuthResponse {
  @ApiProperty({
    type: () => AuthUserDto,
    description: 'Authenticated user profile',
  })
  user: AuthUserDto;

  @ApiProperty({
    type: String,
    description:
      'Short-lived JWT access token sent in the `Authorization: Bearer <accessToken>` header',
    example: '<jwt-header>.<jwt-payload>.<jwt-signature>',
  })
  accessToken: string;
}

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class ApiErrorResponseDto {
  @ApiProperty({
    type: Number,
    description: 'HTTP error status code',
  })
  statusCode: number;

  @ApiProperty({
    description: 'Error message (single string or list of validation errors)',
    oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }],
  })
  message: string | string[];

  @ApiPropertyOptional({
    type: String,
    description: 'HTTP error name',
  })
  error?: string;
}

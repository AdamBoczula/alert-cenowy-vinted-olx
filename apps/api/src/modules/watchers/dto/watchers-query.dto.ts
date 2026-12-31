import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional } from 'class-validator';
import {
  type Platform,
  PLATFORMS,
  type WatchersFilterParams,
} from '@alert-cenowy/shared';

function transformBooleanQueryParam({ value }: { value: unknown }): unknown {
  if (value === 'true') {
    return true;
  }
  if (value === 'false') {
    return false;
  }
  return value;
}

export class WatchersQueryDto implements WatchersFilterParams {
  @ApiPropertyOptional({
    type: String,
    enum: PLATFORMS,
    description: 'Filter watchers by marketplace platform',
    example: 'OLX',
  })
  @IsOptional()
  @IsIn(PLATFORMS)
  platform?: Platform;

  @ApiPropertyOptional({
    type: Boolean,
    description:
      'Filter watchers by active status (accepts only "true" or "false")',
    example: true,
  })
  @Transform(transformBooleanQueryParam)
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

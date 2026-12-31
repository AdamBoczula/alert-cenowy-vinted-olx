import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import {
  type Platform,
  PLATFORMS,
  type UpdateWatcherRequest,
  WATCHER_AI_REQUIREMENTS_MAX_LENGTH,
  WATCHER_AI_THRESHOLD_MAX,
  WATCHER_AI_THRESHOLD_MIN,
  WATCHER_NAME_MAX_LENGTH,
  WATCHER_NAME_MIN_LENGTH,
  WATCHER_PRICE_MAX,
  WATCHER_PRICE_MIN,
  WATCHER_QUERY_MAX_LENGTH,
  WATCHER_QUERY_MIN_LENGTH,
  WATCHER_SEARCH_URL_EXAMPLES,
  WATCHER_SEARCH_URL_MAX_LENGTH,
} from '@alert-cenowy/shared';
import {
  isDefined,
  normalizeOptionalText,
  trimString,
} from './watcher-dto.helpers';

export class UpdateWatcherDto implements UpdateWatcherRequest {
  @ApiPropertyOptional({
    type: String,
    minLength: WATCHER_NAME_MIN_LENGTH,
    maxLength: WATCHER_NAME_MAX_LENGTH,
    description: 'Updated watcher name (cannot be null)',
    example: 'iPhone 13 Pro 256GB',
  })
  @ValidateIf(isDefined)
  @Transform(trimString)
  @IsString()
  @MinLength(WATCHER_NAME_MIN_LENGTH)
  @MaxLength(WATCHER_NAME_MAX_LENGTH)
  name?: string;

  @ApiPropertyOptional({
    type: String,
    enum: PLATFORMS,
    description: 'Updated target marketplace platform (cannot be null)',
    example: 'VINTED',
  })
  @ValidateIf(isDefined)
  @IsIn(PLATFORMS)
  platform?: Platform;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    minLength: WATCHER_QUERY_MIN_LENGTH,
    maxLength: WATCHER_QUERY_MAX_LENGTH,
    description:
      'Updated search phrase, or null when switching to searchUrl mode',
    example: null,
  })
  @Transform(trimString)
  @IsOptional()
  @IsString()
  @MinLength(WATCHER_QUERY_MIN_LENGTH)
  @MaxLength(WATCHER_QUERY_MAX_LENGTH)
  query?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: WATCHER_SEARCH_URL_MAX_LENGTH,
    description:
      'Updated HTTPS search URL on an allowed host for the resulting platform, or null when switching to query mode',
    example: WATCHER_SEARCH_URL_EXAMPLES.VINTED,
  })
  @Transform(trimString)
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(WATCHER_SEARCH_URL_MAX_LENGTH)
  searchUrl?: string | null;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    minimum: WATCHER_PRICE_MIN,
    maximum: WATCHER_PRICE_MAX,
    description:
      'Updated minimum price in whole PLN, or null to clear (must be null in searchUrl mode)',
    example: null,
  })
  @IsOptional()
  @IsInt()
  @Min(WATCHER_PRICE_MIN)
  @Max(WATCHER_PRICE_MAX)
  minPrice?: number | null;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    minimum: WATCHER_PRICE_MIN,
    maximum: WATCHER_PRICE_MAX,
    description:
      'Updated maximum price in whole PLN, or null to clear (must be null in searchUrl mode)',
    example: null,
  })
  @IsOptional()
  @IsInt()
  @Min(WATCHER_PRICE_MIN)
  @Max(WATCHER_PRICE_MAX)
  maxPrice?: number | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: WATCHER_AI_REQUIREMENTS_MAX_LENGTH,
    description:
      'Updated natural-language requirements for future AI classification, or null to clear',
    example: 'Excellent condition, size M',
  })
  @Transform(normalizeOptionalText)
  @IsOptional()
  @IsString()
  @MaxLength(WATCHER_AI_REQUIREMENTS_MAX_LENGTH)
  aiRequirements?: string | null;

  @ApiPropertyOptional({
    type: Number,
    minimum: WATCHER_AI_THRESHOLD_MIN,
    maximum: WATCHER_AI_THRESHOLD_MAX,
    description:
      'Updated AI confidence threshold (0-100) for match classification (cannot be null)',
    example: 80,
  })
  @ValidateIf(isDefined)
  @IsInt()
  @Min(WATCHER_AI_THRESHOLD_MIN)
  @Max(WATCHER_AI_THRESHOLD_MAX)
  aiMatchThreshold?: number;

  @ApiPropertyOptional({
    type: Number,
    minimum: WATCHER_AI_THRESHOLD_MIN,
    maximum: WATCHER_AI_THRESHOLD_MAX,
    description:
      'Updated AI confidence threshold (0-100) for manual review (cannot be null)',
    example: 50,
  })
  @ValidateIf(isDefined)
  @IsInt()
  @Min(WATCHER_AI_THRESHOLD_MIN)
  @Max(WATCHER_AI_THRESHOLD_MAX)
  aiReviewThreshold?: number;

  @ApiPropertyOptional({
    type: Boolean,
    description:
      'Updated flag controlling whether AI analyzes listing images (cannot be null)',
    example: false,
  })
  @ValidateIf(isDefined)
  @IsBoolean()
  aiAnalyzeImages?: boolean;

  @ApiPropertyOptional({
    type: Boolean,
    description: 'Updated watcher active status (cannot be null)',
    example: false,
  })
  @ValidateIf(isDefined)
  @IsBoolean()
  isActive?: boolean;
}

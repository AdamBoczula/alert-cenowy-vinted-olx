import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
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
  type CreateWatcherRequest,
  type Platform,
  PLATFORMS,
  WATCHER_AI_REQUIREMENTS_MAX_LENGTH,
  WATCHER_AI_THRESHOLD_MAX,
  WATCHER_AI_THRESHOLD_MIN,
  WATCHER_DEFAULT_AI_ANALYZE_IMAGES,
  WATCHER_DEFAULT_AI_MATCH_THRESHOLD,
  WATCHER_DEFAULT_AI_REVIEW_THRESHOLD,
  WATCHER_DEFAULT_IS_ACTIVE,
  WATCHER_NAME_MAX_LENGTH,
  WATCHER_NAME_MIN_LENGTH,
  WATCHER_PRICE_MAX,
  WATCHER_PRICE_MIN,
  WATCHER_QUERY_MAX_LENGTH,
  WATCHER_QUERY_MIN_LENGTH,
  WATCHER_SEARCH_URL_MAX_LENGTH,
} from '@alert-cenowy/shared';
import {
  isDefined,
  normalizeOptionalText,
  trimString,
} from './watcher-dto.helpers';

export class CreateWatcherDto implements CreateWatcherRequest {
  @ApiProperty({
    type: String,
    minLength: WATCHER_NAME_MIN_LENGTH,
    maxLength: WATCHER_NAME_MAX_LENGTH,
    description: 'User-defined watcher name',
    example: 'iPhone 13 128GB',
  })
  @Transform(trimString)
  @IsString()
  @MinLength(WATCHER_NAME_MIN_LENGTH)
  @MaxLength(WATCHER_NAME_MAX_LENGTH)
  name: string;

  @ApiProperty({
    type: String,
    enum: PLATFORMS,
    description: 'Target marketplace platform',
    example: 'OLX',
  })
  @IsIn(PLATFORMS)
  platform: Platform;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    minLength: WATCHER_QUERY_MIN_LENGTH,
    maxLength: WATCHER_QUERY_MAX_LENGTH,
    description:
      'Search phrase for keyword mode. Mutually exclusive with searchUrl.',
    example: 'iphone 13',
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
      'HTTPS search URL on an allowed host for the selected platform. Mutually exclusive with query, minPrice, and maxPrice.',
    example: null,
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
      'Optional minimum price in whole PLN (allowed in keyword mode only)',
    example: 1200,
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
      'Optional maximum price in whole PLN (allowed in keyword mode only)',
    example: 2200,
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
      'Optional natural-language requirements for future AI offer classification. Blank values are normalized to null.',
    example: 'Good condition, battery health above 85%',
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
    default: WATCHER_DEFAULT_AI_MATCH_THRESHOLD,
    description:
      'AI confidence threshold (0-100) for classifying an offer as a match',
    example: WATCHER_DEFAULT_AI_MATCH_THRESHOLD,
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
    default: WATCHER_DEFAULT_AI_REVIEW_THRESHOLD,
    description:
      'AI confidence threshold (0-100) for placing an offer into manual review (must be <= aiMatchThreshold)',
    example: WATCHER_DEFAULT_AI_REVIEW_THRESHOLD,
  })
  @ValidateIf(isDefined)
  @IsInt()
  @Min(WATCHER_AI_THRESHOLD_MIN)
  @Max(WATCHER_AI_THRESHOLD_MAX)
  aiReviewThreshold?: number;

  @ApiPropertyOptional({
    type: Boolean,
    default: WATCHER_DEFAULT_AI_ANALYZE_IMAGES,
    description:
      'Whether AI classification should also analyze listing images (defaults to false — description only)',
    example: WATCHER_DEFAULT_AI_ANALYZE_IMAGES,
  })
  @ValidateIf(isDefined)
  @IsBoolean()
  aiAnalyzeImages?: boolean;

  @ApiPropertyOptional({
    type: Boolean,
    default: WATCHER_DEFAULT_IS_ACTIVE,
    description: 'Whether the watcher is active after creation',
    example: WATCHER_DEFAULT_IS_ACTIVE,
  })
  @ValidateIf(isDefined)
  @IsBoolean()
  isActive?: boolean;
}

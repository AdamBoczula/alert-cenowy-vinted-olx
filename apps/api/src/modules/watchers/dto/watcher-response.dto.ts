import { ApiProperty } from '@nestjs/swagger';
import {
  type Platform,
  PLATFORMS,
  type Watcher,
  WATCHER_AI_THRESHOLD_MAX,
  WATCHER_AI_THRESHOLD_MIN,
  WATCHER_DEFAULT_AI_ANALYZE_IMAGES,
  WATCHER_DEFAULT_AI_MATCH_THRESHOLD,
  WATCHER_DEFAULT_AI_REVIEW_THRESHOLD,
  WATCHER_DEFAULT_IS_ACTIVE,
  WATCHER_PRICE_MAX,
  WATCHER_PRICE_MIN,
} from '@alert-cenowy/shared';

export class WatcherResponseDto implements Watcher {
  @ApiProperty({
    type: String,
    format: 'uuid',
    description: 'Unique watcher identifier',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  id: string;

  @ApiProperty({
    type: String,
    description: 'User-defined watcher name',
    example: 'iPhone 13 128GB',
  })
  name: string;

  @ApiProperty({
    type: String,
    enum: PLATFORMS,
    description: 'Target marketplace platform',
    example: 'OLX',
  })
  platform: Platform;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Search phrase used in keyword mode, or null when searchUrl mode is active',
    example: 'iphone 13 128gb',
  })
  query: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Validated HTTPS search URL used in direct link mode, or null when query mode is active',
    example: null,
  })
  searchUrl: string | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    minimum: WATCHER_PRICE_MIN,
    maximum: WATCHER_PRICE_MAX,
    description: 'Optional minimum price in whole PLN (keyword mode only)',
    example: 1200,
  })
  minPrice: number | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    minimum: WATCHER_PRICE_MIN,
    maximum: WATCHER_PRICE_MAX,
    description: 'Optional maximum price in whole PLN (keyword mode only)',
    example: 2200,
  })
  maxPrice: number | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Optional natural-language requirements for future AI offer classification',
    example: 'Good condition, battery health above 85%',
  })
  aiRequirements: string | null;

  @ApiProperty({
    type: Number,
    minimum: WATCHER_AI_THRESHOLD_MIN,
    maximum: WATCHER_AI_THRESHOLD_MAX,
    description:
      'AI confidence threshold (0-100) for classifying an offer as a match',
    example: WATCHER_DEFAULT_AI_MATCH_THRESHOLD,
  })
  aiMatchThreshold: number;

  @ApiProperty({
    type: Number,
    minimum: WATCHER_AI_THRESHOLD_MIN,
    maximum: WATCHER_AI_THRESHOLD_MAX,
    description:
      'AI confidence threshold (0-100) for placing an offer into manual review',
    example: WATCHER_DEFAULT_AI_REVIEW_THRESHOLD,
  })
  aiReviewThreshold: number;

  @ApiProperty({
    type: Boolean,
    description:
      'Whether AI classification should also analyze listing images (description only when false)',
    example: WATCHER_DEFAULT_AI_ANALYZE_IMAGES,
  })
  aiAnalyzeImages: boolean;

  @ApiProperty({
    type: Boolean,
    description: 'Whether the watcher is currently active',
    example: WATCHER_DEFAULT_IS_ACTIVE,
  })
  isActive: boolean;

  @ApiProperty({
    type: String,
    format: 'date-time',
    description: 'Creation timestamp in ISO 8601 format',
    example: '2026-12-30T12:00:00.000Z',
  })
  createdAt: string;

  @ApiProperty({
    type: String,
    format: 'date-time',
    description: 'Last update timestamp in ISO 8601 format',
    example: '2026-12-30T12:00:00.000Z',
  })
  updatedAt: string;
}

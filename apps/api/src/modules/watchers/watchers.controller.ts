import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  type AuthUser,
  PLATFORMS,
  type Watcher,
  WATCHER_DEFAULT_AI_ANALYZE_IMAGES,
  WATCHER_DEFAULT_AI_MATCH_THRESHOLD,
  WATCHER_DEFAULT_AI_REVIEW_THRESHOLD,
  WATCHER_DEFAULT_IS_ACTIVE,
  WATCHER_SEARCH_URL_EXAMPLES,
} from '@alert-cenowy/shared';
import { ApiErrorResponseDto } from '../../common/dto/api-error-response.dto';
import { SWAGGER_BEARER_SECURITY_NAME } from '../../swagger.config';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CreateWatcherDto } from './dto/create-watcher.dto';
import { UpdateWatcherDto } from './dto/update-watcher.dto';
import { WatcherResponseDto } from './dto/watcher-response.dto';
import { WatchersQueryDto } from './dto/watchers-query.dto';
import { WatchersService } from './watchers.service';

const UNAUTHORIZED_EXAMPLE = {
  statusCode: 401,
  message: 'Unauthorized',
  error: 'Unauthorized',
};

const NOT_FOUND_EXAMPLE = {
  statusCode: 404,
  message: 'Watcher not found',
  error: 'Not Found',
};

@ApiTags('watchers')
@ApiBearerAuth(SWAGGER_BEARER_SECURITY_NAME)
@UseGuards(JwtAuthGuard)
@Controller('watchers')
export class WatchersController {
  constructor(private readonly watchersService: WatchersService) {}

  @Post()
  @ApiOperation({
    summary: 'Create a new price alert watcher',
    description:
      'Creates a watcher owned by the authenticated user. Exactly one search mode must be provided: keyword mode (query with optional minPrice/maxPrice) or direct link mode (https searchUrl on an allowed platform host with no price bounds).',
  })
  @ApiBody({
    type: CreateWatcherDto,
    examples: {
      keywordMode: {
        summary: 'Keyword mode with price range',
        value: {
          name: 'iPhone 13 128GB',
          platform: 'OLX',
          query: 'iphone 13 128gb',
          searchUrl: null,
          minPrice: 1200,
          maxPrice: 2200,
          aiRequirements: 'Good condition, battery health above 85%',
          aiMatchThreshold: WATCHER_DEFAULT_AI_MATCH_THRESHOLD,
          aiReviewThreshold: WATCHER_DEFAULT_AI_REVIEW_THRESHOLD,
          aiAnalyzeImages: WATCHER_DEFAULT_AI_ANALYZE_IMAGES,
          isActive: WATCHER_DEFAULT_IS_ACTIVE,
        },
      },
      searchUrlMode: {
        summary: 'Direct search URL mode without price bounds',
        value: {
          name: 'Winter jacket M',
          platform: 'VINTED',
          query: null,
          searchUrl: WATCHER_SEARCH_URL_EXAMPLES.VINTED,
          minPrice: null,
          maxPrice: null,
          aiRequirements: 'Very good condition, size M',
          aiMatchThreshold: 80,
          aiReviewThreshold: 50,
          aiAnalyzeImages: false,
          isActive: true,
        },
      },
    },
  })
  @ApiCreatedResponse({
    description: 'Watcher created successfully.',
    type: WatcherResponseDto,
  })
  @ApiBadRequestResponse({
    description:
      'Invalid request payload, unknown properties (including userId), conflicting search modes, invalid searchUrl, or inconsistent price/AI thresholds.',
    type: ApiErrorResponseDto,
    example: {
      statusCode: 400,
      message: ['Either query or searchUrl must be provided'],
      error: 'Bad Request',
    },
  })
  @ApiUnauthorizedResponse({
    description: 'Missing, invalid, or expired bearer access token.',
    type: ApiErrorResponseDto,
    example: UNAUTHORIZED_EXAMPLE,
  })
  create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateWatcherDto,
  ): Promise<Watcher> {
    return this.watchersService.create(user.id, dto);
  }

  @Get()
  @ApiOperation({
    summary: 'List watchers for the authenticated user',
    description:
      'Returns all watchers owned by the authenticated user ordered by newest first (createdAt DESC, id DESC). Supports optional filtering by platform and active status.',
  })
  @ApiQuery({
    name: 'platform',
    required: false,
    enum: PLATFORMS,
    description: 'Filter watchers by marketplace platform.',
  })
  @ApiQuery({
    name: 'isActive',
    required: false,
    type: Boolean,
    description:
      'Filter watchers by active status (accepts only "true" or "false").',
  })
  @ApiOkResponse({
    description: 'List of watchers matching the filter criteria.',
    type: WatcherResponseDto,
    isArray: true,
  })
  @ApiBadRequestResponse({
    description: 'Invalid or unknown query parameters.',
    type: ApiErrorResponseDto,
    example: {
      statusCode: 400,
      message: ['isActive must be a boolean value'],
      error: 'Bad Request',
    },
  })
  @ApiUnauthorizedResponse({
    description: 'Missing, invalid, or expired bearer access token.',
    type: ApiErrorResponseDto,
    example: UNAUTHORIZED_EXAMPLE,
  })
  findAll(
    @CurrentUser() user: AuthUser,
    @Query() query: WatchersQueryDto,
  ): Promise<Watcher[]> {
    return this.watchersService.findAll(user.id, query);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Get a single watcher by ID',
    description:
      'Returns full details for a watcher owned by the authenticated user. Returns 404 for both missing IDs and watchers owned by other users.',
  })
  @ApiParam({
    name: 'id',
    type: String,
    format: 'uuid',
    description: 'Watcher UUID.',
  })
  @ApiOkResponse({
    description: 'Watcher details.',
    type: WatcherResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'Invalid UUID format for watcher ID.',
    type: ApiErrorResponseDto,
    example: {
      statusCode: 400,
      message: 'Validation failed (uuid is expected)',
      error: 'Bad Request',
    },
  })
  @ApiUnauthorizedResponse({
    description: 'Missing, invalid, or expired bearer access token.',
    type: ApiErrorResponseDto,
    example: UNAUTHORIZED_EXAMPLE,
  })
  @ApiNotFoundResponse({
    description: 'Watcher not found for the authenticated user.',
    type: ApiErrorResponseDto,
    example: NOT_FOUND_EXAMPLE,
  })
  findOne(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<Watcher> {
    return this.watchersService.findOne(user.id, id);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Partially update a watcher',
    description:
      'Updates the provided fields of a watcher owned by the authenticated user and validates domain invariants against the resulting merged state. Returns 404 for missing IDs or watchers owned by other users.',
  })
  @ApiBody({
    type: UpdateWatcherDto,
    examples: {
      toggleActive: {
        summary: 'Pause watcher',
        value: {
          isActive: false,
        },
      },
      switchToSearchUrlMode: {
        summary: 'Switch watcher to direct search URL mode',
        value: {
          platform: 'VINTED',
          query: null,
          searchUrl: WATCHER_SEARCH_URL_EXAMPLES.VINTED,
          minPrice: null,
          maxPrice: null,
          aiRequirements: 'Excellent condition, size M',
          aiMatchThreshold: 80,
          aiReviewThreshold: 50,
        },
      },
    },
  })
  @ApiParam({
    name: 'id',
    type: String,
    format: 'uuid',
    description: 'Watcher UUID.',
  })
  @ApiOkResponse({
    description: 'Updated watcher details.',
    type: WatcherResponseDto,
  })
  @ApiBadRequestResponse({
    description:
      'Invalid UUID, invalid/null non-nullable field, unknown properties (including userId), or invalid resulting watcher state.',
    type: ApiErrorResponseDto,
    example: {
      statusCode: 400,
      message: [
        'aiReviewThreshold must be less than or equal to aiMatchThreshold',
      ],
      error: 'Bad Request',
    },
  })
  @ApiUnauthorizedResponse({
    description: 'Missing, invalid, or expired bearer access token.',
    type: ApiErrorResponseDto,
    example: UNAUTHORIZED_EXAMPLE,
  })
  @ApiNotFoundResponse({
    description: 'Watcher not found for the authenticated user.',
    type: ApiErrorResponseDto,
    example: NOT_FOUND_EXAMPLE,
  })
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateWatcherDto,
  ): Promise<Watcher> {
    return this.watchersService.update(user.id, id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Delete a watcher',
    description:
      'Permanently deletes a watcher owned by the authenticated user. Returns 404 for missing IDs or watchers owned by other users.',
  })
  @ApiParam({
    name: 'id',
    type: String,
    format: 'uuid',
    description: 'Watcher UUID.',
  })
  @ApiNoContentResponse({
    description: 'Watcher deleted successfully (empty response body).',
  })
  @ApiBadRequestResponse({
    description: 'Invalid UUID format for watcher ID.',
    type: ApiErrorResponseDto,
    example: {
      statusCode: 400,
      message: 'Validation failed (uuid is expected)',
      error: 'Bad Request',
    },
  })
  @ApiUnauthorizedResponse({
    description: 'Missing, invalid, or expired bearer access token.',
    type: ApiErrorResponseDto,
    example: UNAUTHORIZED_EXAMPLE,
  })
  @ApiNotFoundResponse({
    description: 'Watcher not found for the authenticated user.',
    type: ApiErrorResponseDto,
    example: NOT_FOUND_EXAMPLE,
  })
  remove(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<void> {
    return this.watchersService.remove(user.id, id);
  }
}

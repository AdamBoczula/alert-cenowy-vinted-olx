import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import {
  AUTH_REFRESH_TOKEN_MAX_LENGTH,
  type AuthResponse,
  type AuthUser,
} from '@alert-cenowy/shared';
import { ApiErrorResponseDto } from '../../common/dto/api-error-response.dto';
import {
  SWAGGER_BEARER_SECURITY_NAME,
  SWAGGER_COOKIE_SECURITY_NAME,
} from '../../swagger.config';
import { AUTH_CONFIG, type AuthConfig } from './auth.config';
import { AuthService } from './auth.service';
import { CurrentUser } from './decorators/current-user.decorator';
import { AuthResponseDto, AuthUserDto } from './dto/auth-response.dto';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import {
  clearRefreshTokenCookie,
  extractRefreshTokenCookie,
  REFRESH_TOKEN_COOKIE_NAME,
  REFRESH_TOKEN_COOKIE_PATH,
  setRefreshTokenCookie,
} from './utils/refresh-token-cookie';

const INVALID_REFRESH_TOKEN_MESSAGE = 'Invalid or expired refresh token';

const SET_COOKIE_HEADER_DOC = {
  'Set-Cookie': {
    description: `Sets cookie \`${REFRESH_TOKEN_COOKIE_NAME}=<jwt>; Max-Age=<ttlSeconds>; Path=${REFRESH_TOKEN_COOKIE_PATH}; HttpOnly; SameSite=Strict\` (plus \`; Secure\` when AUTH_COOKIE_SECURE=true; default TTL 7d per JWT_REFRESH_EXPIRES_IN).`,
    schema: {
      type: 'string',
      example: `${REFRESH_TOKEN_COOKIE_NAME}=<jwt>; Max-Age=604800; Path=${REFRESH_TOKEN_COOKIE_PATH}; HttpOnly; SameSite=Strict`,
    },
  },
};

const CLEAR_COOKIE_HEADER_DOC = {
  'Set-Cookie': {
    description: `Clears cookie \`${REFRESH_TOKEN_COOKIE_NAME}=; Path=${REFRESH_TOKEN_COOKIE_PATH}; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; SameSite=Strict\` (plus \`; Secure\` when AUTH_COOKIE_SECURE=true).`,
    schema: {
      type: 'string',
      example: `${REFRESH_TOKEN_COOKIE_NAME}=; Path=${REFRESH_TOKEN_COOKIE_PATH}; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; SameSite=Strict`,
    },
  },
};

function isValidRefreshCookieFormat(
  token: string | undefined,
): token is string {
  return (
    typeof token === 'string' &&
    token.trim().length > 0 &&
    token.length <= AUTH_REFRESH_TOKEN_MAX_LENGTH
  );
}

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  private readonly cookieSecure: boolean;

  constructor(
    private readonly authService: AuthService,
    @Inject(AUTH_CONFIG) authConfig: AuthConfig,
  ) {
    this.cookieSecure = authConfig.cookieSecure;
  }

  @Post('register')
  @ApiOperation({
    summary: 'Register a new user',
    description:
      `Creates a user account, returns accessToken in JSON, and sets the HttpOnly cookie ${REFRESH_TOKEN_COOKIE_NAME} ` +
      `(SameSite=Strict, Path=${REFRESH_TOKEN_COOKIE_PATH}, Secure controlled by AUTH_COOKIE_SECURE). ` +
      `For local HTTP testing, set AUTH_COOKIE_SECURE=false.`,
  })
  @ApiCreatedResponse({
    description: 'Account created and session started.',
    type: AuthResponseDto,
    headers: SET_COOKIE_HEADER_DOC,
  })
  @ApiBadRequestResponse({
    description:
      'Invalid input payload (e.g. malformed email, password outside 8–128 characters, or unexpected properties).',
    type: ApiErrorResponseDto,
    example: {
      statusCode: 400,
      message: [
        'email must be an email',
        'password must be longer than or equal to 8 characters',
      ],
      error: 'Bad Request',
    },
  })
  @ApiConflictResponse({
    description: 'An account with the given email address already exists.',
    type: ApiErrorResponseDto,
    example: {
      statusCode: 409,
      message: 'Email is already registered',
      error: 'Conflict',
    },
  })
  async register(
    @Body() dto: RegisterDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponse> {
    const session = await this.authService.register(dto);
    setRefreshTokenCookie(
      res,
      session.refreshToken,
      session.refreshExpiresAt,
      this.cookieSecure,
    );
    return {
      user: session.user,
      accessToken: session.accessToken,
    };
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Log in a user',
    description:
      `Authenticates the user, returns accessToken in JSON, and sets the HttpOnly cookie ${REFRESH_TOKEN_COOKIE_NAME} ` +
      `(SameSite=Strict, Path=${REFRESH_TOKEN_COOKIE_PATH}, Secure controlled by AUTH_COOKIE_SECURE). ` +
      `For local HTTP testing, set AUTH_COOKIE_SECURE=false.`,
  })
  @ApiOkResponse({
    description: 'Login succeeded and session started.',
    type: AuthResponseDto,
    headers: SET_COOKIE_HEADER_DOC,
  })
  @ApiBadRequestResponse({
    description: 'Invalid login payload format or unexpected properties.',
    type: ApiErrorResponseDto,
    example: {
      statusCode: 400,
      message: ['email must be an email'],
      error: 'Bad Request',
    },
  })
  @ApiUnauthorizedResponse({
    description:
      'Invalid credentials (generic message protecting against user enumeration).',
    type: ApiErrorResponseDto,
    example: {
      statusCode: 401,
      message: 'Invalid email or password',
      error: 'Unauthorized',
    },
  })
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponse> {
    const session = await this.authService.login(dto);
    setRefreshTokenCookie(
      res,
      session.refreshToken,
      session.refreshExpiresAt,
      this.cookieSecure,
    );
    return {
      user: session.user,
      accessToken: session.accessToken,
    };
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiCookieAuth(SWAGGER_COOKIE_SECURITY_NAME)
  @ApiOperation({
    summary: 'Refresh session and rotate token (HttpOnly cookie)',
    description:
      `Requires no JSON body. Uses only the HttpOnly cookie ${REFRESH_TOKEN_COOKIE_NAME} ` +
      `(SameSite=Strict, Path=${REFRESH_TOKEN_COOKIE_PATH}, Secure controlled by AUTH_COOKIE_SECURE), ` +
      `which the browser sends automatically after register/login — it cannot be read or manually injected via JavaScript or the Authorize dialog. ` +
      `For local HTTP testing, set AUTH_COOKIE_SECURE=false.`,
  })
  @ApiOkResponse({
    description: 'Session refreshed; the refresh_token cookie was rotated.',
    type: AuthResponseDto,
    headers: SET_COOKIE_HEADER_DOC,
  })
  @ApiUnauthorizedResponse({
    description:
      'Missing, invalid, expired, revoked, or reused refresh token (reuse detection). Clears the cookie.',
    type: ApiErrorResponseDto,
    headers: CLEAR_COOKIE_HEADER_DOC,
    example: {
      statusCode: 401,
      message: INVALID_REFRESH_TOKEN_MESSAGE,
      error: 'Unauthorized',
    },
  })
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponse> {
    const token = extractRefreshTokenCookie(req);
    if (!isValidRefreshCookieFormat(token)) {
      clearRefreshTokenCookie(res, this.cookieSecure);
      throw new UnauthorizedException(INVALID_REFRESH_TOKEN_MESSAGE);
    }

    try {
      const session = await this.authService.refresh(token);
      setRefreshTokenCookie(
        res,
        session.refreshToken,
        session.refreshExpiresAt,
        this.cookieSecure,
      );
      return {
        user: session.user,
        accessToken: session.accessToken,
      };
    } catch (error) {
      if (error instanceof UnauthorizedException) {
        clearRefreshTokenCookie(res, this.cookieSecure);
      }
      throw error;
    }
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiCookieAuth(SWAGGER_COOKIE_SECURITY_NAME)
  @ApiOperation({
    summary: 'Log out user (idempotent, HttpOnly cookie)',
    description:
      `Requires no JSON body. Always clears the HttpOnly cookie ${REFRESH_TOKEN_COOKIE_NAME} ` +
      `(SameSite=Strict, Path=${REFRESH_TOKEN_COOKIE_PATH}, Secure controlled by AUTH_COOKIE_SECURE) ` +
      `and revokes the current session in the database if the token is present and valid. ` +
      `The cookie is managed automatically by the browser (for local HTTP testing, set AUTH_COOKIE_SECURE=false).`,
  })
  @ApiNoContentResponse({
    description: 'Logged out (empty body); the cookie was cleared.',
    headers: CLEAR_COOKIE_HEADER_DOC,
  })
  async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    clearRefreshTokenCookie(res, this.cookieSecure);

    const token = extractRefreshTokenCookie(req);
    if (isValidRefreshCookieFormat(token)) {
      await this.authService.logout(token);
    }
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth(SWAGGER_BEARER_SECURITY_NAME)
  @ApiOperation({
    summary: 'Get the currently authenticated user profile',
    description:
      'Requires a valid JWT `accessToken` in the `Authorization: Bearer <accessToken>` header.',
  })
  @ApiOkResponse({
    description: 'Authenticated user profile.',
    type: AuthUserDto,
  })
  @ApiUnauthorizedResponse({
    description:
      'Missing, invalid, or expired accessToken, refresh token used instead of accessToken, or deleted user.',
    type: ApiErrorResponseDto,
    example: {
      statusCode: 401,
      message: 'Unauthorized',
      error: 'Unauthorized',
    },
  })
  getMe(@CurrentUser() user: AuthUser): AuthUser {
    return user;
  }
}

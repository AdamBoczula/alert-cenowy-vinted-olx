import type { ApiErrorResponse } from '@alert-cenowy/shared';
import { i18n } from '../../i18n';

export type ApiErrorContext = 'login' | 'register' | 'health' | 'default';

export interface ApiErrorOptions {
  statusCode: number;
  messages: string[];
  error?: string;
  isNetworkError?: boolean;
  data?: unknown;
  cause?: unknown;
}

export class SessionStaleError extends Error {
  constructor(message = 'Session changed while refreshing token.') {
    super(message);
    this.name = 'SessionStaleError';
  }
}

export class ApiError extends Error {
  readonly statusCode: number;
  readonly messages: string[];
  readonly error?: string;
  readonly isNetworkError: boolean;
  readonly data?: unknown;

  constructor(options: ApiErrorOptions) {
    const primaryMessage =
      options.messages[0] ?? getDefaultMessage(options.statusCode);
    super(
      primaryMessage,
      options.cause !== undefined ? { cause: options.cause } : undefined,
    );
    this.name = 'ApiError';
    this.statusCode = options.statusCode;
    this.messages =
      options.messages.length > 0 ? options.messages : [primaryMessage];
    this.error = options.error;
    this.isNetworkError = options.isNetworkError ?? false;
    this.data = options.data;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isApiErrorBody(value: unknown): value is Partial<ApiErrorResponse> {
  if (!isRecord(value)) {
    return false;
  }

  const hasValidMessage =
    typeof value.message === 'string' ||
    (Array.isArray(value.message) &&
      value.message.every((item) => typeof item === 'string'));

  return hasValidMessage || typeof value.error === 'string';
}

function getDefaultMessage(statusCode: number): string {
  if (statusCode === 0) {
    return i18n.t('errors.network');
  }
  if (statusCode === 400) {
    return i18n.t('errors.badRequest');
  }
  if (statusCode === 401) {
    return i18n.t('errors.unauthorized');
  }
  if (statusCode === 409) {
    return i18n.t('errors.registerConflict');
  }
  if (statusCode === 503) {
    return i18n.t('errors.healthDegraded');
  }
  if (statusCode >= 500) {
    return i18n.t('errors.server');
  }
  return i18n.t('errors.unexpected');
}

export function createNetworkError(cause?: unknown): ApiError {
  return new ApiError({
    statusCode: 0,
    messages: [i18n.t('errors.network')],
    isNetworkError: true,
    cause,
  });
}

export function parseApiErrorResponse(
  statusCode: number,
  body: unknown,
): ApiError {
  if (isApiErrorBody(body)) {
    const rawMessage = body.message;
    const messages =
      typeof rawMessage === 'string'
        ? rawMessage.trim()
          ? [rawMessage.trim()]
          : []
        : Array.isArray(rawMessage)
          ? rawMessage
              .map((item) => item.trim())
              .filter((item) => item.length > 0)
          : [];

    return new ApiError({
      statusCode,
      messages:
        messages.length > 0 ? messages : [getDefaultMessage(statusCode)],
      error: typeof body.error === 'string' ? body.error : undefined,
      data: body,
    });
  }

  return new ApiError({
    statusCode,
    messages: [getDefaultMessage(statusCode)],
    data: body,
  });
}

function mapValidationMessageToPolish(message: string): string | null {
  const normalized = message.toLowerCase();

  if (normalized.includes('email must be an email')) {
    return i18n.t('errors.validation.emailInvalid');
  }
  if (normalized.includes('email must be shorter than or equal to')) {
    return i18n.t('errors.validation.emailTooLong');
  }
  if (normalized.includes('email should not be empty')) {
    return i18n.t('errors.validation.emailRequired');
  }
  if (normalized.includes('password must be longer than or equal to')) {
    return i18n.t('errors.validation.passwordTooShort');
  }
  if (normalized.includes('password must be shorter than or equal to')) {
    return i18n.t('errors.validation.passwordTooLong');
  }
  if (normalized.includes('password should not be empty')) {
    return i18n.t('errors.validation.passwordRequired');
  }
  if (normalized.includes('should not exist')) {
    return i18n.t('errors.validation.unsupportedField');
  }

  return null;
}

export function getApiErrorMessages(
  error: unknown,
  context: ApiErrorContext = 'default',
): string[] {
  if (!(error instanceof ApiError)) {
    return [
      context === 'health'
        ? i18n.t('errors.healthOffline')
        : i18n.t('errors.network'),
    ];
  }

  if (error.isNetworkError || error.statusCode === 0) {
    return [
      context === 'health'
        ? i18n.t('errors.healthOffline')
        : i18n.t('errors.network'),
    ];
  }

  if (context === 'health') {
    if (error.statusCode === 503) {
      return [i18n.t('errors.healthDegraded')];
    }
    return [i18n.t('errors.healthOffline')];
  }

  if (error.statusCode === 401 && context === 'login') {
    return [i18n.t('errors.loginUnauthorized')];
  }

  if (error.statusCode === 409 && context === 'register') {
    return [i18n.t('errors.registerConflict')];
  }

  if (error.statusCode === 400) {
    const mapped = error.messages
      .map(mapValidationMessageToPolish)
      .filter((msg): msg is string => msg !== null);

    if (mapped.length > 0) {
      return Array.from(new Set(mapped));
    }
    return [i18n.t('errors.badRequest')];
  }

  if (error.statusCode === 401) {
    return [i18n.t('errors.unauthorized')];
  }

  if (error.statusCode >= 500) {
    return [i18n.t('errors.server')];
  }

  return [i18n.t('errors.badRequest')];
}

export function getApiErrorMessage(
  error: unknown,
  context: ApiErrorContext = 'default',
): string {
  return getApiErrorMessages(error, context)[0] ?? i18n.t('errors.server');
}

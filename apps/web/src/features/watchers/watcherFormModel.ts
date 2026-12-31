import {
  getWatcherSearchMode,
  isValidWatcherSearchUrl,
  WATCHER_AI_REQUIREMENTS_MAX_LENGTH,
  WATCHER_AI_THRESHOLD_MAX,
  WATCHER_AI_THRESHOLD_MIN,
  WATCHER_ALLOWED_SEARCH_HOSTS,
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
  type CreateWatcherRequest,
  type Platform,
  type UpdateWatcherRequest,
  type Watcher,
  type WatcherSearchMode,
} from '@alert-cenowy/shared';
import { i18n } from '../../i18n';

export interface WatcherFormValues {
  name: string;
  platform: Platform;
  searchMode: WatcherSearchMode;
  query: string;
  minPrice: string;
  maxPrice: string;
  searchUrl: string;
  aiRequirements: string;
  aiMatchThreshold: string;
  aiReviewThreshold: string;
  aiAnalyzeImages: boolean;
  isActive: boolean;
}

export type WatcherFormErrors = Partial<
  Record<keyof WatcherFormValues, string>
>;

export type ParsedIntegerResult =
  { kind: 'empty' } | { kind: 'valid'; value: number } | { kind: 'invalid' };

const NON_NEGATIVE_INTEGER_PATTERN = /^\d+$/;

export function parseOptionalInteger(raw: string): ParsedIntegerResult {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return { kind: 'empty' };
  }
  if (!NON_NEGATIVE_INTEGER_PATTERN.test(trimmed)) {
    return { kind: 'invalid' };
  }
  const value = Number(trimmed);
  if (!Number.isSafeInteger(value)) {
    return { kind: 'invalid' };
  }
  return { kind: 'valid', value };
}

export function createInitialWatcherFormValues(
  watcher?: Watcher | null,
): WatcherFormValues {
  if (!watcher) {
    return {
      name: '',
      platform: 'OLX',
      searchMode: 'query',
      query: '',
      minPrice: '',
      maxPrice: '',
      searchUrl: '',
      aiRequirements: '',
      aiMatchThreshold: String(WATCHER_DEFAULT_AI_MATCH_THRESHOLD),
      aiReviewThreshold: String(WATCHER_DEFAULT_AI_REVIEW_THRESHOLD),
      aiAnalyzeImages: WATCHER_DEFAULT_AI_ANALYZE_IMAGES,
      isActive: WATCHER_DEFAULT_IS_ACTIVE,
    };
  }

  return {
    name: watcher.name,
    platform: watcher.platform,
    searchMode: getWatcherSearchMode(watcher),
    query: watcher.query ?? '',
    minPrice: watcher.minPrice !== null ? String(watcher.minPrice) : '',
    maxPrice: watcher.maxPrice !== null ? String(watcher.maxPrice) : '',
    searchUrl: watcher.searchUrl ?? '',
    aiRequirements: watcher.aiRequirements ?? '',
    aiMatchThreshold: String(watcher.aiMatchThreshold),
    aiReviewThreshold: String(watcher.aiReviewThreshold),
    aiAnalyzeImages: watcher.aiAnalyzeImages,
    isActive: watcher.isActive,
  };
}

export function formatAllowedHosts(platform: Platform): string {
  return WATCHER_ALLOWED_SEARCH_HOSTS[platform].join(' / ');
}

export function validateWatcherForm(
  values: WatcherFormValues,
): WatcherFormErrors {
  const errors: WatcherFormErrors = {};

  const trimmedName = values.name.trim();
  if (trimmedName.length === 0) {
    errors.name = i18n.t('watchers.form.validation.nameRequired');
  } else if (
    trimmedName.length < WATCHER_NAME_MIN_LENGTH ||
    trimmedName.length > WATCHER_NAME_MAX_LENGTH
  ) {
    errors.name = i18n.t('watchers.form.validation.nameLength', {
      min: WATCHER_NAME_MIN_LENGTH,
      max: WATCHER_NAME_MAX_LENGTH,
    });
  }

  if (values.searchMode === 'query') {
    const trimmedQuery = values.query.trim();
    if (trimmedQuery.length === 0) {
      errors.query = i18n.t('watchers.form.validation.queryRequired');
    } else if (
      trimmedQuery.length < WATCHER_QUERY_MIN_LENGTH ||
      trimmedQuery.length > WATCHER_QUERY_MAX_LENGTH
    ) {
      errors.query = i18n.t('watchers.form.validation.queryLength', {
        min: WATCHER_QUERY_MIN_LENGTH,
        max: WATCHER_QUERY_MAX_LENGTH,
      });
    }

    const parsedMin = parseOptionalInteger(values.minPrice);
    const parsedMax = parseOptionalInteger(values.maxPrice);

    if (
      parsedMin.kind === 'invalid' ||
      (parsedMin.kind === 'valid' &&
        (parsedMin.value < WATCHER_PRICE_MIN ||
          parsedMin.value > WATCHER_PRICE_MAX))
    ) {
      errors.minPrice = i18n.t('watchers.form.validation.priceInteger', {
        max: WATCHER_PRICE_MAX,
      });
    }

    if (
      parsedMax.kind === 'invalid' ||
      (parsedMax.kind === 'valid' &&
        (parsedMax.value < WATCHER_PRICE_MIN ||
          parsedMax.value > WATCHER_PRICE_MAX))
    ) {
      errors.maxPrice = i18n.t('watchers.form.validation.priceInteger', {
        max: WATCHER_PRICE_MAX,
      });
    }

    if (
      !errors.minPrice &&
      !errors.maxPrice &&
      parsedMin.kind === 'valid' &&
      parsedMax.kind === 'valid' &&
      parsedMin.value > parsedMax.value
    ) {
      errors.maxPrice = i18n.t('watchers.form.validation.priceRangeOrder');
    }
  } else {
    const trimmedUrl = values.searchUrl.trim();
    if (trimmedUrl.length === 0) {
      errors.searchUrl = i18n.t('watchers.form.validation.searchUrlRequired');
    } else if (!isValidWatcherSearchUrl(trimmedUrl, values.platform)) {
      errors.searchUrl = i18n.t('watchers.form.validation.searchUrlInvalid', {
        hosts: formatAllowedHosts(values.platform),
      });
    }
  }

  const trimmedRequirements = values.aiRequirements.trim();
  if (trimmedRequirements.length > WATCHER_AI_REQUIREMENTS_MAX_LENGTH) {
    errors.aiRequirements = i18n.t(
      'watchers.form.validation.aiRequirementsMaxLength',
      { max: WATCHER_AI_REQUIREMENTS_MAX_LENGTH },
    );
  }

  const parsedMatch = parseOptionalInteger(values.aiMatchThreshold);
  const parsedReview = parseOptionalInteger(values.aiReviewThreshold);

  if (
    parsedMatch.kind !== 'valid' ||
    parsedMatch.value < WATCHER_AI_THRESHOLD_MIN ||
    parsedMatch.value > WATCHER_AI_THRESHOLD_MAX
  ) {
    errors.aiMatchThreshold = i18n.t(
      'watchers.form.validation.aiThresholdInteger',
      {
        min: WATCHER_AI_THRESHOLD_MIN,
        max: WATCHER_AI_THRESHOLD_MAX,
      },
    );
  }

  if (
    parsedReview.kind !== 'valid' ||
    parsedReview.value < WATCHER_AI_THRESHOLD_MIN ||
    parsedReview.value > WATCHER_AI_THRESHOLD_MAX
  ) {
    errors.aiReviewThreshold = i18n.t(
      'watchers.form.validation.aiThresholdInteger',
      {
        min: WATCHER_AI_THRESHOLD_MIN,
        max: WATCHER_AI_THRESHOLD_MAX,
      },
    );
  }

  if (
    !errors.aiMatchThreshold &&
    !errors.aiReviewThreshold &&
    parsedMatch.kind === 'valid' &&
    parsedReview.kind === 'valid' &&
    parsedReview.value > parsedMatch.value
  ) {
    errors.aiReviewThreshold = i18n.t(
      'watchers.form.validation.aiThresholdsOrder',
    );
  }

  return errors;
}

export function buildCreateWatcherPayload(
  values: WatcherFormValues,
): CreateWatcherRequest {
  const parsedMatch = parseOptionalInteger(values.aiMatchThreshold);
  const parsedReview = parseOptionalInteger(values.aiReviewThreshold);
  const trimmedRequirements = values.aiRequirements.trim();

  const basePayload: CreateWatcherRequest = {
    name: values.name.trim(),
    platform: values.platform,
    aiMatchThreshold:
      parsedMatch.kind === 'valid'
        ? parsedMatch.value
        : WATCHER_DEFAULT_AI_MATCH_THRESHOLD,
    aiReviewThreshold:
      parsedReview.kind === 'valid'
        ? parsedReview.value
        : WATCHER_DEFAULT_AI_REVIEW_THRESHOLD,
    aiAnalyzeImages: values.aiAnalyzeImages,
    isActive: values.isActive,
  };

  if (trimmedRequirements.length > 0) {
    basePayload.aiRequirements = trimmedRequirements;
  }

  if (values.searchMode === 'query') {
    basePayload.query = values.query.trim();
    const parsedMin = parseOptionalInteger(values.minPrice);
    const parsedMax = parseOptionalInteger(values.maxPrice);
    if (parsedMin.kind === 'valid') {
      basePayload.minPrice = parsedMin.value;
    }
    if (parsedMax.kind === 'valid') {
      basePayload.maxPrice = parsedMax.value;
    }
  } else {
    basePayload.searchUrl = values.searchUrl.trim();
  }

  return basePayload;
}

export function buildUpdateWatcherPayload(
  values: WatcherFormValues,
): UpdateWatcherRequest {
  const parsedMatch = parseOptionalInteger(values.aiMatchThreshold);
  const parsedReview = parseOptionalInteger(values.aiReviewThreshold);
  const trimmedRequirements = values.aiRequirements.trim();

  const basePayload: UpdateWatcherRequest = {
    name: values.name.trim(),
    platform: values.platform,
    aiRequirements: trimmedRequirements.length > 0 ? trimmedRequirements : null,
    aiMatchThreshold:
      parsedMatch.kind === 'valid'
        ? parsedMatch.value
        : WATCHER_DEFAULT_AI_MATCH_THRESHOLD,
    aiReviewThreshold:
      parsedReview.kind === 'valid'
        ? parsedReview.value
        : WATCHER_DEFAULT_AI_REVIEW_THRESHOLD,
    aiAnalyzeImages: values.aiAnalyzeImages,
    isActive: values.isActive,
  };

  if (values.searchMode === 'query') {
    const parsedMin = parseOptionalInteger(values.minPrice);
    const parsedMax = parseOptionalInteger(values.maxPrice);
    return {
      ...basePayload,
      query: values.query.trim(),
      searchUrl: null,
      minPrice: parsedMin.kind === 'valid' ? parsedMin.value : null,
      maxPrice: parsedMax.kind === 'valid' ? parsedMax.value : null,
    };
  }

  // Explicitly clear fields from the previous search mode when switching to searchUrl.
  return {
    ...basePayload,
    query: null,
    minPrice: null,
    maxPrice: null,
    searchUrl: values.searchUrl.trim(),
  };
}

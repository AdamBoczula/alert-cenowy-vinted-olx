import {
  type CreateWatcherRequest,
  getWatcherSearchMode,
  isValidWatcherSearchUrl,
  type Platform,
  type UpdateWatcherRequest,
  type Watcher,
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
  WATCHER_SEARCH_URL_EXAMPLES,
  WATCHER_SEARCH_URL_MAX_LENGTH,
  type WatcherSearchMode,
  type WatchersFilterParams,
} from './index';

describe('watchers constants and defaults', () => {
  it('exports validation limits and default values from package root', () => {
    expect(WATCHER_NAME_MIN_LENGTH).toBe(1);
    expect(WATCHER_NAME_MAX_LENGTH).toBe(120);
    expect(WATCHER_QUERY_MIN_LENGTH).toBe(2);
    expect(WATCHER_QUERY_MAX_LENGTH).toBe(200);
    expect(WATCHER_SEARCH_URL_MAX_LENGTH).toBe(2048);
    expect(WATCHER_PRICE_MIN).toBe(0);
    expect(WATCHER_PRICE_MAX).toBe(10_000_000);
    expect(WATCHER_AI_REQUIREMENTS_MAX_LENGTH).toBe(2000);
    expect(WATCHER_AI_THRESHOLD_MIN).toBe(0);
    expect(WATCHER_AI_THRESHOLD_MAX).toBe(100);

    expect(WATCHER_DEFAULT_AI_MATCH_THRESHOLD).toBe(75);
    expect(WATCHER_DEFAULT_AI_REVIEW_THRESHOLD).toBe(45);
    expect(WATCHER_DEFAULT_AI_ANALYZE_IMAGES).toBe(false);
    expect(WATCHER_DEFAULT_IS_ACTIVE).toBe(true);
  });

  it('exports allowed search hosts and valid example URLs per platform', () => {
    expect(WATCHER_ALLOWED_SEARCH_HOSTS).toEqual({
      OLX: ['olx.pl', 'www.olx.pl'],
      VINTED: ['vinted.pl', 'www.vinted.pl'],
    });

    expect(
      isValidWatcherSearchUrl(WATCHER_SEARCH_URL_EXAMPLES.OLX, 'OLX'),
    ).toBe(true);
    expect(
      isValidWatcherSearchUrl(WATCHER_SEARCH_URL_EXAMPLES.VINTED, 'VINTED'),
    ).toBe(true);
  });

  it('re-exports watcher contract types from package root', () => {
    const mode: WatcherSearchMode = 'query';
    const watcher: Watcher = {
      id: '11111111-1111-4111-8111-111111111111',
      name: 'iPhone 13 128GB',
      platform: 'OLX',
      query: 'iphone 13',
      searchUrl: null,
      minPrice: 1000,
      maxPrice: 2000,
      aiRequirements: 'Good battery health',
      aiMatchThreshold: WATCHER_DEFAULT_AI_MATCH_THRESHOLD,
      aiReviewThreshold: WATCHER_DEFAULT_AI_REVIEW_THRESHOLD,
      aiAnalyzeImages: WATCHER_DEFAULT_AI_ANALYZE_IMAGES,
      isActive: WATCHER_DEFAULT_IS_ACTIVE,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    const createPayload: CreateWatcherRequest = {
      name: watcher.name,
      platform: watcher.platform,
      query: watcher.query,
    };
    const updatePayload: UpdateWatcherRequest = {
      isActive: false,
      query: null,
      searchUrl: WATCHER_SEARCH_URL_EXAMPLES.OLX,
    };
    const filters: WatchersFilterParams = {
      platform: 'OLX',
      isActive: true,
    };

    expect(mode).toBe('query');
    expect(createPayload.platform).toBe('OLX');
    expect(updatePayload.isActive).toBe(false);
    expect(filters.platform).toBe('OLX');
  });
});

describe('getWatcherSearchMode', () => {
  it('returns searchUrl when searchUrl is non-null', () => {
    expect(
      getWatcherSearchMode({
        query: null,
        searchUrl: 'https://www.olx.pl/oferty/q-iphone/',
      }),
    ).toBe('searchUrl');
  });

  it('returns query when searchUrl is null', () => {
    expect(
      getWatcherSearchMode({
        query: 'iphone',
        searchUrl: null,
      }),
    ).toBe('query');
  });
});

describe('isValidWatcherSearchUrl', () => {
  it('accepts allowed OLX and Vinted HTTPS URLs', () => {
    expect(
      isValidWatcherSearchUrl('https://www.olx.pl/oferty/q-iphone/', 'OLX'),
    ).toBe(true);
    expect(isValidWatcherSearchUrl('https://olx.pl/elektronika/', 'OLX')).toBe(
      true,
    );
    expect(
      isValidWatcherSearchUrl(
        '  https://www.vinted.pl/catalog?search_text=kurtka  ',
        'VINTED',
      ),
    ).toBe(true);
    expect(isValidWatcherSearchUrl('https://vinted.pl/catalog', 'VINTED')).toBe(
      true,
    );
  });

  it('matches hostnames case-insensitively', () => {
    expect(
      isValidWatcherSearchUrl('https://WWW.OLX.PL/oferty/q-rower/', 'OLX'),
    ).toBe(true);
    expect(
      isValidWatcherSearchUrl(
        'https://Vinted.PL/catalog?search_text=but',
        'VINTED',
      ),
    ).toBe(true);
  });

  it('rejects cross-platform URLs', () => {
    expect(
      isValidWatcherSearchUrl('https://www.vinted.pl/catalog', 'OLX'),
    ).toBe(false);
    expect(isValidWatcherSearchUrl('https://olx.pl/oferty/', 'VINTED')).toBe(
      false,
    );
  });

  it('rejects non-HTTPS protocols', () => {
    expect(
      isValidWatcherSearchUrl('http://www.olx.pl/oferty/q-iphone/', 'OLX'),
    ).toBe(false);
    expect(isValidWatcherSearchUrl('javascript:alert(1)', 'OLX')).toBe(false);
    expect(isValidWatcherSearchUrl('file:///etc/passwd', 'VINTED')).toBe(false);
    expect(isValidWatcherSearchUrl('ftp://www.olx.pl/oferty/', 'OLX')).toBe(
      false,
    );
  });

  it('rejects URLs with embedded credentials', () => {
    expect(
      isValidWatcherSearchUrl(
        'https://user:pass@www.olx.pl/oferty/q-iphone/',
        'OLX',
      ),
    ).toBe(false);
    expect(
      isValidWatcherSearchUrl('https://user@www.vinted.pl/catalog', 'VINTED'),
    ).toBe(false);
  });

  it('rejects URLs with non-default ports', () => {
    expect(
      isValidWatcherSearchUrl('https://www.olx.pl:8443/oferty/', 'OLX'),
    ).toBe(false);
    expect(
      isValidWatcherSearchUrl('https://vinted.pl:444/catalog', 'VINTED'),
    ).toBe(false);
  });

  it('rejects lookalike and spoofed hostnames', () => {
    expect(
      isValidWatcherSearchUrl('https://olx.pl.evil.com/oferty/', 'OLX'),
    ).toBe(false);
    expect(isValidWatcherSearchUrl('https://notolx.pl/oferty/', 'OLX')).toBe(
      false,
    );
    expect(
      isValidWatcherSearchUrl(
        'https://www.vinted.pl.example.org/catalog',
        'VINTED',
      ),
    ).toBe(false);
    expect(isValidWatcherSearchUrl('https://sub.olx.pl/oferty/', 'OLX')).toBe(
      false,
    );
  });

  it('rejects empty, whitespace-only, control-character, and overly long URLs', () => {
    expect(isValidWatcherSearchUrl('', 'OLX')).toBe(false);
    expect(isValidWatcherSearchUrl('   ', 'VINTED')).toBe(false);
    expect(
      isValidWatcherSearchUrl('https://www.olx.pl/oferty/\nq-test/', 'OLX'),
    ).toBe(false);
    expect(
      isValidWatcherSearchUrl('https://www.olx.pl/oferty/\u0000q-test/', 'OLX'),
    ).toBe(false);
    expect(
      isValidWatcherSearchUrl('https://www.olx.pl/oferty/\u007fq-test/', 'OLX'),
    ).toBe(false);
    expect(
      isValidWatcherSearchUrl(
        'https://www.olx.pl/oferty/q-hello world/',
        'OLX',
      ),
    ).toBe(false);

    const exactMaxPath = 'a'.repeat(
      WATCHER_SEARCH_URL_MAX_LENGTH - 'https://www.olx.pl/'.length,
    );
    expect(
      isValidWatcherSearchUrl(`https://www.olx.pl/${exactMaxPath}`, 'OLX'),
    ).toBe(true);
    expect(
      isValidWatcherSearchUrl(`https://www.olx.pl/${exactMaxPath}b`, 'OLX'),
    ).toBe(false);
  });

  it('returns false for non-string URLs or unknown platforms at runtime', () => {
    expect(isValidWatcherSearchUrl(null as unknown as string, 'OLX')).toBe(
      false,
    );
    expect(
      isValidWatcherSearchUrl(
        'https://www.olx.pl/oferty/',
        'ALLEGRO' as Platform,
      ),
    ).toBe(false);
  });
});

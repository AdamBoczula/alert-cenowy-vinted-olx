import { BadRequestException } from '@nestjs/common';
import { toWatcherResponse } from './mappers/watcher.mapper';
import {
  assertValidWatcherState,
  type WatcherCandidateState,
} from './validators/watcher-state.validator';

function buildState(
  overrides: Partial<WatcherCandidateState> = {},
): WatcherCandidateState {
  return {
    platform: 'OLX',
    query: 'iphone 13',
    searchUrl: null,
    minPrice: 1000,
    maxPrice: 2000,
    aiMatchThreshold: 75,
    aiReviewThreshold: 45,
    ...overrides,
  };
}

describe('assertValidWatcherState', () => {
  it('accepts valid keyword mode state with and without price bounds', () => {
    expect(() => assertValidWatcherState(buildState())).not.toThrow();
    expect(() =>
      assertValidWatcherState(buildState({ minPrice: null, maxPrice: null })),
    ).not.toThrow();
    expect(() =>
      assertValidWatcherState(buildState({ minPrice: 1500, maxPrice: 1500 })),
    ).not.toThrow();
  });

  it('accepts valid searchUrl mode state with matching platform and no price bounds', () => {
    expect(() =>
      assertValidWatcherState(
        buildState({
          platform: 'VINTED',
          query: null,
          searchUrl: 'https://www.vinted.pl/catalog?search_text=kurtka',
          minPrice: null,
          maxPrice: null,
          aiMatchThreshold: 80,
          aiReviewThreshold: 80,
        }),
      ),
    ).not.toThrow();
  });

  it('rejects when neither query nor searchUrl is provided', () => {
    expect(() =>
      assertValidWatcherState(buildState({ query: null, searchUrl: null })),
    ).toThrow(BadRequestException);

    try {
      assertValidWatcherState(buildState({ query: null, searchUrl: null }));
    } catch (error) {
      expect((error as BadRequestException).getResponse()).toMatchObject({
        message: ['Either query or searchUrl must be provided'],
      });
    }
  });

  it('rejects when both query and searchUrl are provided', () => {
    try {
      assertValidWatcherState(
        buildState({
          query: 'iphone',
          searchUrl: 'https://www.olx.pl/oferty/q-iphone/',
        }),
      );
      fail('Expected BadRequestException');
    } catch (error) {
      expect(error).toBeInstanceOf(BadRequestException);
      expect((error as BadRequestException).getResponse()).toMatchObject({
        message: ['Provide either query or searchUrl, not both'],
      });
    }
  });

  it('rejects minPrice > maxPrice in keyword mode', () => {
    try {
      assertValidWatcherState(buildState({ minPrice: 2500, maxPrice: 2000 }));
      fail('Expected BadRequestException');
    } catch (error) {
      expect(error).toBeInstanceOf(BadRequestException);
      expect((error as BadRequestException).getResponse()).toMatchObject({
        message: ['minPrice must be less than or equal to maxPrice'],
      });
    }
  });

  it('rejects minPrice or maxPrice when searchUrl is provided', () => {
    try {
      assertValidWatcherState(
        buildState({
          query: null,
          searchUrl: 'https://www.olx.pl/oferty/q-iphone/',
          minPrice: 100,
          maxPrice: null,
        }),
      );
      fail('Expected BadRequestException');
    } catch (error) {
      expect(error).toBeInstanceOf(BadRequestException);
      expect((error as BadRequestException).getResponse()).toMatchObject({
        message: [
          'minPrice and maxPrice are not allowed when searchUrl is provided',
        ],
      });
    }
  });

  it('rejects searchUrl that violates platform host or HTTPS policy', () => {
    try {
      assertValidWatcherState(
        buildState({
          platform: 'OLX',
          query: null,
          searchUrl: 'https://www.vinted.pl/catalog',
          minPrice: null,
          maxPrice: null,
        }),
      );
      fail('Expected BadRequestException');
    } catch (error) {
      expect(error).toBeInstanceOf(BadRequestException);
      expect((error as BadRequestException).getResponse()).toMatchObject({
        message: [
          'searchUrl must be a valid https URL on an allowed host for the selected platform',
        ],
      });
    }
  });

  it('collects multiple validation violations in a single exception', () => {
    try {
      assertValidWatcherState(
        buildState({
          platform: 'OLX',
          query: null,
          searchUrl: 'http://www.vinted.pl/catalog',
          minPrice: null,
          maxPrice: 500,
          aiMatchThreshold: 40,
          aiReviewThreshold: 60,
        }),
      );
      fail('Expected BadRequestException');
    } catch (error) {
      expect(error).toBeInstanceOf(BadRequestException);
      expect((error as BadRequestException).getResponse()).toMatchObject({
        message: [
          'minPrice and maxPrice are not allowed when searchUrl is provided',
          'searchUrl must be a valid https URL on an allowed host for the selected platform',
          'aiReviewThreshold must be less than or equal to aiMatchThreshold',
        ],
      });
    }
  });
});

describe('toWatcherResponse', () => {
  it('maps entity fields to API contract without exposing userId', () => {
    const createdAt = new Date('2026-12-30T10:00:00.000Z');
    const updatedAt = new Date('2026-12-30T11:30:00.000Z');
    const result = toWatcherResponse({
      id: '11111111-1111-4111-8111-111111111111',
      userId: '22222222-2222-4222-8222-222222222222',
      name: 'iPhone 13',
      platform: 'OLX',
      query: 'iphone 13',
      searchUrl: null,
      minPrice: 1200,
      maxPrice: 2200,
      aiRequirements: 'Good battery',
      aiMatchThreshold: 75,
      aiReviewThreshold: 45,
      aiAnalyzeImages: false,
      isActive: true,
      createdAt,
      updatedAt,
    });

    expect(result).toEqual({
      id: '11111111-1111-4111-8111-111111111111',
      name: 'iPhone 13',
      platform: 'OLX',
      query: 'iphone 13',
      searchUrl: null,
      minPrice: 1200,
      maxPrice: 2200,
      aiRequirements: 'Good battery',
      aiMatchThreshold: 75,
      aiReviewThreshold: 45,
      aiAnalyzeImages: false,
      isActive: true,
      createdAt: '2026-12-30T10:00:00.000Z',
      updatedAt: '2026-12-30T11:30:00.000Z',
    });
    expect('userId' in result).toBe(false);
  });
});

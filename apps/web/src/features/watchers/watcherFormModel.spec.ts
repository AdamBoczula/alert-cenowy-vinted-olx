import type { Watcher } from '@alert-cenowy/shared';
import { describe, expect, it } from 'vitest';
import {
  buildCreateWatcherPayload,
  buildUpdateWatcherPayload,
  createInitialWatcherFormValues,
  parseOptionalInteger,
  validateWatcherForm,
} from './watcherFormModel';

const SAMPLE_WATCHER: Watcher = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Rower szosowy',
  platform: 'OLX',
  query: 'rower szosowy',
  searchUrl: null,
  minPrice: 1000,
  maxPrice: 3000,
  aiRequirements: 'Rozmiar M',
  aiMatchThreshold: 80,
  aiReviewThreshold: 50,
  aiAnalyzeImages: true,
  isActive: false,
  createdAt: '2026-12-30T10:00:00.000Z',
  updatedAt: '2026-12-30T10:00:00.000Z',
};

describe('watcherFormModel', () => {
  describe('parseOptionalInteger', () => {
    it('distinguishes empty, valid, and invalid values', () => {
      expect(parseOptionalInteger('   ')).toEqual({ kind: 'empty' });
      expect(parseOptionalInteger(' 120 ')).toEqual({
        kind: 'valid',
        value: 120,
      });
      expect(parseOptionalInteger('-5')).toEqual({ kind: 'invalid' });
      expect(parseOptionalInteger('12.5')).toEqual({ kind: 'invalid' });
      expect(parseOptionalInteger('abc')).toEqual({ kind: 'invalid' });
    });
  });

  describe('createInitialWatcherFormValues', () => {
    it('returns default values for a new watcher', () => {
      const values = createInitialWatcherFormValues();

      expect(values.platform).toBe('OLX');
      expect(values.searchMode).toBe('query');
      expect(values.aiMatchThreshold).toBe('75');
      expect(values.aiReviewThreshold).toBe('45');
      expect(values.aiAnalyzeImages).toBe(false);
      expect(values.isActive).toBe(true);
    });

    it('maps an existing watcher for editing', () => {
      const values = createInitialWatcherFormValues(SAMPLE_WATCHER);

      expect(values).toEqual({
        name: 'Rower szosowy',
        platform: 'OLX',
        searchMode: 'query',
        query: 'rower szosowy',
        minPrice: '1000',
        maxPrice: '3000',
        searchUrl: '',
        aiRequirements: 'Rozmiar M',
        aiMatchThreshold: '80',
        aiReviewThreshold: '50',
        aiAnalyzeImages: true,
        isActive: false,
      });
    });
  });

  describe('validateWatcherForm', () => {
    it('reports price range and AI threshold order errors in query mode', () => {
      const values = createInitialWatcherFormValues();
      values.name = 'Laptop';
      values.query = 'thinkpad';
      values.minPrice = '2000';
      values.maxPrice = '1000';
      values.aiMatchThreshold = '40';
      values.aiReviewThreshold = '60';

      const errors = validateWatcherForm(values);

      expect(errors.maxPrice).toBeTruthy();
      expect(errors.aiReviewThreshold).toBeTruthy();
    });

    it('rejects mismatched platform host in searchUrl mode', () => {
      const values = createInitialWatcherFormValues();
      values.name = 'Kurtka';
      values.platform = 'VINTED';
      values.searchMode = 'searchUrl';
      values.searchUrl = 'https://www.olx.pl/oferty/q-kurtka/';

      const errors = validateWatcherForm(values);

      expect(errors.searchUrl).toBeTruthy();
      expect(errors.query).toBeUndefined();
    });
  });

  describe('payload builders', () => {
    it('omits inactive mode fields in buildCreateWatcherPayload', () => {
      const values = createInitialWatcherFormValues();
      values.name = '  iPhone 13  ';
      values.query = '  iphone 13  ';
      values.minPrice = '1200';
      values.searchUrl = 'https://www.olx.pl/oferty/q-ignored/';

      const payload = buildCreateWatcherPayload(values);

      expect(payload).toEqual({
        name: 'iPhone 13',
        platform: 'OLX',
        query: 'iphone 13',
        minPrice: 1200,
        aiMatchThreshold: 75,
        aiReviewThreshold: 45,
        aiAnalyzeImages: false,
        isActive: true,
      });
    });

    it('explicitly nulls previous mode fields when switching to searchUrl in PATCH', () => {
      const values = createInitialWatcherFormValues(SAMPLE_WATCHER);
      values.searchMode = 'searchUrl';
      values.searchUrl = '  https://www.olx.pl/oferty/q-rower/  ';
      values.aiRequirements = '   ';

      const payload = buildUpdateWatcherPayload(values);

      expect(payload).toEqual({
        name: 'Rower szosowy',
        platform: 'OLX',
        query: null,
        minPrice: null,
        maxPrice: null,
        searchUrl: 'https://www.olx.pl/oferty/q-rower/',
        aiRequirements: null,
        aiMatchThreshold: 80,
        aiReviewThreshold: 50,
        aiAnalyzeImages: true,
        isActive: false,
      });
    });
  });
});

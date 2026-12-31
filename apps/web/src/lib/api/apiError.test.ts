import { describe, expect, it } from 'vitest';
import { ApiError, getApiErrorMessage, getApiErrorMessages } from './apiError';

describe('apiError (watchers context)', () => {
  it('maps 404 in watchers context to watcherNotFound message', () => {
    const error = new ApiError({
      statusCode: 404,
      messages: ['Watcher not found'],
    });

    expect(getApiErrorMessage(error, 'watchers')).toBe(
      'Nie znaleziono wybranego alertu. Mógł zostać usunięty lub nie należy do Twojego konta.',
    );
  });

  it('maps watcher cross-field and DTO validation messages to Polish', () => {
    const error = new ApiError({
      statusCode: 400,
      messages: [
        'minPrice must be less than or equal to maxPrice',
        'searchUrl must be a valid https URL on an allowed host for the selected platform',
        'aiReviewThreshold must be less than or equal to aiMatchThreshold',
        'Provide either query or searchUrl, not both',
        'minPrice and maxPrice are not allowed when searchUrl is provided',
        'property userId should not exist',
      ],
    });

    expect(getApiErrorMessages(error, 'watchers')).toEqual([
      'Cena minimalna nie może być większa niż cena maksymalna.',
      'Podaj poprawny link HTTPS w dozwolonej domenie dla wybranej platformy.',
      'Próg przeglądu AI nie może być większy niż próg dopasowania.',
      'Użyj tylko jednego trybu: frazy wyszukiwania albo gotowego linku.',
      'Ceny minimalna i maksymalna nie mogą być ustawione razem z gotowym linkiem.',
      'Formularz zawiera nieobsługiwane pole.',
    ]);
  });

  it('maps searchUrl length errors including minLength to searchUrlInvalid', () => {
    const error = new ApiError({
      statusCode: 400,
      messages: [
        'searchUrl must be longer than or equal to 1 characters',
        'searchUrl must be shorter than or equal to 2048 characters',
      ],
    });

    expect(getApiErrorMessages(error, 'watchers')).toEqual([
      'Podaj poprawny link HTTPS w dozwolonej domenie dla wybranej platformy.',
    ]);
  });

  it('falls back to generic badRequest message for unknown 400 validation errors', () => {
    const error = new ApiError({
      statusCode: 400,
      messages: ['some unexpected backend validation rule failed'],
    });

    expect(getApiErrorMessages(error, 'watchers')).toEqual([
      'Sprawdź poprawność wprowadzonych danych.',
    ]);
  });
});

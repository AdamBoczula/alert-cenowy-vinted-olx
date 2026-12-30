import { describe, expect, it } from 'vitest';
import { formatDate, formatDateTime, formatUptime } from './format';

describe('format helpers', () => {
  it('formats valid ISO date and date-time in pl-PL locale', () => {
    const iso = '2026-05-15T10:30:00.000Z';
    const formattedDate = formatDate(iso);
    const formattedDateTime = formatDateTime(iso);

    expect(formattedDate).toContain('2026');
    expect(formattedDateTime).toContain('2026');
    expect(formattedDate).not.toBe('—');
    expect(formattedDateTime).not.toBe('—');
  });

  it('returns em dash for invalid date strings', () => {
    expect(formatDate('not-a-date')).toBe('—');
    expect(formatDateTime('')).toBe('—');
  });

  it('formats uptime seconds into readable Polish units', () => {
    expect(formatUptime(0)).toBe('0 s');
    expect(formatUptime(42.9)).toBe('42 s');
    expect(formatUptime(60)).toBe('1 min');
    expect(formatUptime(125)).toBe('2 min 5 s');
    expect(formatUptime(3600)).toBe('1 godz.');
    expect(formatUptime(3720)).toBe('1 godz. 2 min');
  });

  it('returns em dash for negative or non-finite uptime values', () => {
    expect(formatUptime(-5)).toBe('—');
    expect(formatUptime(Number.NaN)).toBe('—');
    expect(formatUptime(Number.POSITIVE_INFINITY)).toBe('—');
  });
});

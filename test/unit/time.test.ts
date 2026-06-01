import { describe, it, expect } from 'vitest';
import { mergeSegments, filterNoise, sumDurations, formatDuration } from '../../src/util/time';

describe('mergeSegments', () => {
  it('returns empty array for empty input', () => {
    expect(mergeSegments([])).toEqual([]);
  });

  it('returns single segment unchanged', () => {
    const result = mergeSegments([{ start: 10, end: 20 }]);
    expect(result).toEqual([{ start: 10, end: 20 }]);
  });

  it('merges two overlapping segments', () => {
    const result = mergeSegments([
      { start: 0, end: 15 },
      { start: 10, end: 25 },
    ]);
    expect(result).toEqual([{ start: 0, end: 25 }]);
  });

  it('merges adjacent segments (end === start)', () => {
    const result = mergeSegments([
      { start: 0, end: 10 },
      { start: 10, end: 20 },
    ]);
    expect(result).toEqual([{ start: 0, end: 20 }]);
  });

  it('does not merge disjoint segments', () => {
    const result = mergeSegments([
      { start: 0, end: 10 },
      { start: 20, end: 30 },
    ]);
    expect(result).toEqual([
      { start: 0, end: 10 },
      { start: 20, end: 30 },
    ]);
  });

  it('handles nested segment (fully contained)', () => {
    const result = mergeSegments([
      { start: 0, end: 50 },
      { start: 10, end: 20 },
    ]);
    expect(result).toEqual([{ start: 0, end: 50 }]);
  });

  it('handles identical segments', () => {
    const result = mergeSegments([
      { start: 5, end: 15 },
      { start: 5, end: 15 },
    ]);
    expect(result).toEqual([{ start: 5, end: 15 }]);
  });

  it('handles unsorted input', () => {
    const result = mergeSegments([
      { start: 30, end: 40 },
      { start: 0, end: 10 },
      { start: 5, end: 35 },
    ]);
    expect(result).toEqual([{ start: 0, end: 40 }]);
  });

  it('handles complex chain of overlapping segments', () => {
    const result = mergeSegments([
      { start: 0, end: 10 },
      { start: 5, end: 15 },
      { start: 14, end: 25 },
      { start: 30, end: 40 },
      { start: 35, end: 50 },
    ]);
    expect(result).toEqual([
      { start: 0, end: 25 },
      { start: 30, end: 50 },
    ]);
  });

  it('handles many identical start times', () => {
    const result = mergeSegments([
      { start: 0, end: 5 },
      { start: 0, end: 10 },
      { start: 0, end: 3 },
    ]);
    expect(result).toEqual([{ start: 0, end: 10 }]);
  });

  it('does not mutate input array', () => {
    const input = [
      { start: 10, end: 20 },
      { start: 0, end: 15 },
    ];
    const inputCopy = JSON.parse(JSON.stringify(input));
    mergeSegments(input);
    expect(input).toEqual(inputCopy);
  });
});

describe('filterNoise', () => {
  it('returns empty for empty input', () => {
    expect(filterNoise([], 5000)).toEqual([]);
  });

  it('keeps segments at exactly the threshold', () => {
    const result = filterNoise([{ start: 0, end: 5000 }], 5000);
    expect(result).toHaveLength(1);
  });

  it('discards segments below threshold', () => {
    const result = filterNoise([{ start: 0, end: 4999 }], 5000);
    expect(result).toHaveLength(0);
  });

  it('filters mixed segments correctly', () => {
    const result = filterNoise(
      [
        { start: 0, end: 3000 }, // discard
        { start: 5000, end: 15000 }, // keep (10s)
        { start: 20000, end: 21000 }, // discard (1s)
        { start: 30000, end: 36000 }, // keep (6s)
      ],
      5000,
    );
    expect(result).toHaveLength(2);
    expect(result[0]).toEqual({ start: 5000, end: 15000 });
    expect(result[1]).toEqual({ start: 30000, end: 36000 });
  });
});

describe('sumDurations', () => {
  it('returns 0 for empty input', () => {
    expect(sumDurations([])).toBe(0);
  });

  it('sums single segment', () => {
    expect(sumDurations([{ start: 0, end: 10000 }])).toBe(10000);
  });

  it('sums multiple segments', () => {
    const result = sumDurations([
      { start: 0, end: 10000 },
      { start: 20000, end: 35000 },
      { start: 50000, end: 55000 },
    ]);
    expect(result).toBe(30000); // 10 + 15 + 5
  });
});

describe('formatDuration', () => {
  it('formats seconds only', () => {
    expect(formatDuration(30000)).toBe('30s');
  });

  it('formats minutes and seconds', () => {
    expect(formatDuration(300000)).toBe('5m 0s');
  });

  it('formats minutes with remaining seconds', () => {
    expect(formatDuration(125000)).toBe('2m 5s');
  });

  it('formats hours, minutes, and seconds', () => {
    expect(formatDuration(3725000)).toBe('1h 2m 5s');
  });

  it('formats exact hour', () => {
    expect(formatDuration(3600000)).toBe('1h 0m 0s');
  });

  it('formats zero', () => {
    expect(formatDuration(0)).toBe('0s');
  });

  it('formats multi-hour duration', () => {
    expect(formatDuration(12600000)).toBe('3h 30m 0s');
  });

  it('formats sub-second as 0s', () => {
    expect(formatDuration(500)).toBe('0s');
  });
});

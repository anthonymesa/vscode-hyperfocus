import { TimeSegment } from '../types';

/**
 * Merge overlapping or adjacent time segments into non-overlapping intervals.
 */
export function mergeSegments(segments: TimeSegment[]): TimeSegment[] {
  if (segments.length === 0) return [];

  const sorted = [...segments].sort((a, b) => a.start - b.start);
  const merged: TimeSegment[] = [{ ...sorted[0] }];

  for (let i = 1; i < sorted.length; i++) {
    const current = sorted[i];
    const last = merged[merged.length - 1];

    if (current.start <= last.end) {
      last.end = Math.max(last.end, current.end);
    } else {
      merged.push({ ...current });
    }
  }

  return merged;
}

/**
 * Filter out segments shorter than a minimum duration.
 */
export function filterNoise(segments: TimeSegment[], minDurationMs: number): TimeSegment[] {
  return segments.filter((s) => s.end - s.start >= minDurationMs);
}

/**
 * Sum the total duration of a list of segments (in milliseconds).
 */
export function sumDurations(segments: TimeSegment[]): number {
  return segments.reduce((total, s) => total + (s.end - s.start), 0);
}

/**
 * Format a duration in milliseconds to a human-readable string with seconds granularity.
 */
export function formatDuration(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) {
    return `${hours}h ${minutes}m ${seconds}s`;
  }
  if (minutes > 0) {
    return `${minutes}m ${seconds}s`;
  }
  return `${seconds}s`;
}

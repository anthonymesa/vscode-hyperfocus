import { Session, TimeSegment } from './types';
import { mergeSegments, sumDurations } from './util/time';

export interface SessionMetrics {
  /** Total attention time across all files (ms). May double-count overlapping file segments. */
  attentionTime: number;
  /** Actual wall-clock time worked, with overlaps merged (ms). */
  uniqueWorkedTime: number;
  /** Number of editor transitions during the session. */
  contextSwitches: number;
  /** Duration of the longest uninterrupted focus block on a single file (ms). */
  longestFocusBlock: number;
  /** Total number of distinct files touched. */
  filesTouched: number;
}

export interface FileRanking {
  path: string;
  /** Total attention time for this file (ms). */
  totalTime: number;
}

/**
 * Computes derived metrics from raw session segment data.
 */
export class MetricsEngine {
  /**
   * Compute all v1 metrics for a session.
   */
  computeAll(session: Session): SessionMetrics {
    return {
      attentionTime: this.attentionTime(session),
      uniqueWorkedTime: this.uniqueWorkedTime(session),
      contextSwitches: this.contextSwitches(session),
      longestFocusBlock: this.longestFocusBlock(session),
      filesTouched: session.fileActivities.length,
    };
  }

  /**
   * FR-13: Sum of all segment durations across all files.
   * This counts overlapping file segments multiple times.
   */
  attentionTime(session: Session): number {
    let total = 0;
    for (const activity of session.fileActivities) {
      total += sumDurations(activity.segments);
    }
    return total;
  }

  /**
   * FR-14: Merge all segments from all files into non-overlapping intervals,
   * then sum their durations. This is the actual wall-clock time spent coding.
   */
  uniqueWorkedTime(session: Session): number {
    const allSegments: TimeSegment[] = [];
    for (const activity of session.fileActivities) {
      allSegments.push(...activity.segments);
    }

    if (allSegments.length === 0) return 0;

    const merged = mergeSegments(allSegments);
    return sumDurations(merged);
  }

  /**
   * FR-15: Count editor transitions.
   * Derived from the chronological order of segment starts across all files.
   * Each time the active file changes, it's a context switch.
   */
  contextSwitches(session: Session): number {
    // Collect all segments with their file path, sorted by start time
    const entries: Array<{ path: string; start: number }> = [];
    for (const activity of session.fileActivities) {
      for (const segment of activity.segments) {
        entries.push({ path: activity.path, start: segment.start });
      }
    }

    if (entries.length <= 1) return 0;

    entries.sort((a, b) => a.start - b.start);

    let switches = 0;
    for (let i = 1; i < entries.length; i++) {
      if (entries[i].path !== entries[i - 1].path) {
        switches++;
      }
    }

    return switches;
  }

  /**
   * FR-16: Find the longest uninterrupted segment on a single file.
   */
  longestFocusBlock(session: Session): number {
    let longest = 0;
    for (const activity of session.fileActivities) {
      for (const segment of activity.segments) {
        const duration = segment.end - segment.start;
        if (duration > longest) {
          longest = duration;
        }
      }
    }
    return longest;
  }

  /**
   * Get top N files ranked by total attention time (descending).
   */
  topFiles(session: Session, n: number = 10): FileRanking[] {
    const rankings: FileRanking[] = session.fileActivities.map((activity) => ({
      path: activity.path,
      totalTime: sumDurations(activity.segments),
    }));

    rankings.sort((a, b) => b.totalTime - a.totalTime);

    return rankings.slice(0, n);
  }
}

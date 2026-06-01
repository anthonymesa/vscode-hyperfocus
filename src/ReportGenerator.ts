import { Session, TimeSegment } from './types';
import { MetricsEngine } from './MetricsEngine';
import { formatDuration } from './util/time';

/**
 * Formats session metrics into human-readable reports.
 */
export class ReportGenerator {
  private readonly metricsEngine: MetricsEngine;

  constructor(metricsEngine: MetricsEngine) {
    this.metricsEngine = metricsEngine;
  }

  /**
   * Generate a full plain-text session report.
   */
  generateText(session: Session): string {
    const metrics = this.metricsEngine.computeAll(session);
    const topFiles = this.metricsEngine.topFiles(session, 10);

    const lines: string[] = [];

    lines.push('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    lines.push(`  Session: ${session.name}`);
    lines.push('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    lines.push('');
    lines.push(`  Started .............. ${this.formatTimestamp(session.startedAt)}`);
    if (session.endedAt) {
      lines.push(`  Ended ................ ${this.formatTimestamp(session.endedAt)}`);
    } else {
      lines.push(`  Ended ................ (in progress)`);
    }
    lines.push(`  Unique Worked Time ... ${formatDuration(metrics.uniqueWorkedTime)}`);
    lines.push(`  Attention Time ....... ${formatDuration(metrics.attentionTime)}`);
    lines.push(`  Files Touched ........ ${metrics.filesTouched}`);
    lines.push(`  Context Switches ..... ${metrics.contextSwitches}`);
    lines.push(`  Longest Focus Block .. ${formatDuration(metrics.longestFocusBlock)}`);

    if (topFiles.length > 0) {
      lines.push('');
      lines.push('  Top Files:');
      const maxPathLen = Math.min(40, Math.max(...topFiles.map((f) => f.path.length)));
      for (const file of topFiles) {
        const paddedPath = file.path.padEnd(maxPathLen, ' ');
        lines.push(`    ${paddedPath} ${formatDuration(file.totalTime)}`);
      }
    }

    // ASCII Timeline
    const timeline = this.generateTimeline(session);
    if (timeline) {
      lines.push('');
      lines.push('  Timeline:');
      lines.push('');
      lines.push(timeline);
    }

    lines.push('');
    lines.push('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');

    return lines.join('\n');
  }

  /**
   * Generate a markdown session report.
   */
  generateMarkdown(session: Session): string {
    const metrics = this.metricsEngine.computeAll(session);
    const topFiles = this.metricsEngine.topFiles(session, 10);

    const lines: string[] = [];

    lines.push(`# Session Report: ${session.name}`);
    lines.push('');
    lines.push('## Summary');
    lines.push('');
    lines.push(`| Metric | Value |`);
    lines.push(`|--------|-------|`);
    lines.push(`| Started | ${this.formatTimestamp(session.startedAt)} |`);
    lines.push(
      `| Ended | ${session.endedAt ? this.formatTimestamp(session.endedAt) : '_(in progress)_'} |`,
    );
    lines.push(`| Unique Worked Time | **${formatDuration(metrics.uniqueWorkedTime)}** |`);
    lines.push(`| Attention Time | ${formatDuration(metrics.attentionTime)} |`);
    lines.push(`| Files Touched | ${metrics.filesTouched} |`);
    lines.push(`| Context Switches | ${metrics.contextSwitches} |`);
    lines.push(`| Longest Focus Block | ${formatDuration(metrics.longestFocusBlock)} |`);

    if (topFiles.length > 0) {
      lines.push('');
      lines.push('## Top Files');
      lines.push('');
      lines.push('| File | Time |');
      lines.push('|------|------|');
      for (const file of topFiles) {
        lines.push(`| \`${file.path}\` | ${formatDuration(file.totalTime)} |`);
      }
    }

    // ASCII Timeline
    const timeline = this.generateTimeline(session);
    if (timeline) {
      lines.push('');
      lines.push('## Timeline');
      lines.push('');
      lines.push('```');
      lines.push(timeline);
      lines.push('```');
    }

    return lines.join('\n');
  }

  /**
   * Generate an ASCII timeline showing file activity over the session duration.
   * Each row represents a file, with characters indicating active (█) and inactive (·) periods.
   */
  generateTimeline(session: Session, width: number = 60): string | null {
    if (session.fileActivities.length === 0) return null;

    // Determine the time bounds of the session
    const sessionStart = session.startedAt;
    const sessionEnd = session.endedAt ?? Date.now();
    const totalDuration = sessionEnd - sessionStart;

    if (totalDuration <= 0) return null;

    // Determine label width from file paths
    const maxLabelLen = Math.min(
      24,
      Math.max(...session.fileActivities.map((fa) => this.truncatePath(fa.path).length)),
    );

    const lines: string[] = [];

    // Header with time axis
    const timeAxisLabel = this.buildTimeAxis(sessionStart, sessionEnd, width);
    lines.push(`${''.padEnd(maxLabelLen + 3)}${timeAxisLabel}`);
    lines.push(`${''.padEnd(maxLabelLen + 3)}${'┼' + '─'.repeat(width) + '┼'}`);

    // Sort files by their first segment start time
    const sortedActivities = [...session.fileActivities].sort((a, b) => {
      const aStart = a.segments.length > 0 ? a.segments[0].start : Infinity;
      const bStart = b.segments.length > 0 ? b.segments[0].start : Infinity;
      return aStart - bStart;
    });

    for (const activity of sortedActivities) {
      const label = this.truncatePath(activity.path).padEnd(maxLabelLen);
      const bar = this.renderFileBar(activity.segments, sessionStart, totalDuration, width);
      lines.push(`  ${label} │${bar}│`);
    }

    // Footer
    lines.push(`${''.padEnd(maxLabelLen + 3)}${'┼' + '─'.repeat(width) + '┼'}`);

    return lines.join('\n');
  }

  private renderFileBar(
    segments: TimeSegment[],
    sessionStart: number,
    totalDuration: number,
    width: number,
  ): string {
    const chars = new Array(width).fill('·');

    for (const segment of segments) {
      const startPos = Math.floor(((segment.start - sessionStart) / totalDuration) * width);
      const endPos = Math.ceil(((segment.end - sessionStart) / totalDuration) * width);

      const clampedStart = Math.max(0, Math.min(width - 1, startPos));
      const clampedEnd = Math.max(0, Math.min(width, endPos));

      for (let i = clampedStart; i < clampedEnd; i++) {
        chars[i] = '█';
      }
    }

    return chars.join('');
  }

  private buildTimeAxis(sessionStart: number, sessionEnd: number, width: number): string {
    const startLabel = this.formatTime(sessionStart);
    const endLabel = this.formatTime(sessionEnd);

    // Place start label at left, end label at right
    const middleWidth = width - startLabel.length - endLabel.length;
    if (middleWidth < 2) {
      return (
        startLabel + ' '.repeat(Math.max(1, width - startLabel.length - endLabel.length)) + endLabel
      );
    }

    return startLabel + ' '.repeat(middleWidth) + endLabel;
  }

  private formatTime(ms: number): string {
    const date = new Date(ms);
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  }

  private truncatePath(filePath: string): string {
    if (filePath.length <= 24) return filePath;
    return '…' + filePath.slice(filePath.length - 23);
  }

  private formatTimestamp(ms: number): string {
    const date = new Date(ms);
    return date.toLocaleString();
  }
}

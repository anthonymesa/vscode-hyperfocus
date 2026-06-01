import { describe, it, expect, beforeEach } from 'vitest';
import { ReportGenerator } from '../../src/ReportGenerator';
import { MetricsEngine } from '../../src/MetricsEngine';
import { Session } from '../../src/types';

function makeSession(): Session {
  return {
    id: 'report-test',
    name: 'Authentication Rewrite',
    startedAt: 1717232400000, // 2024-06-01 09:00 UTC
    endedAt: 1717248600000, // 2024-06-01 13:30 UTC
    fileActivities: [
      {
        path: 'src/auth.ts',
        segments: [
          { start: 1717232400000, end: 1717235640000 }, // 54m
        ],
      },
      {
        path: 'src/token.ts',
        segments: [
          { start: 1717235640000, end: 1717238100000 }, // 41m
        ],
      },
      {
        path: 'src/login.tsx',
        segments: [
          { start: 1717238100000, end: 1717240080000 }, // 33m
        ],
      },
    ],
  };
}

describe('ReportGenerator', () => {
  let generator: ReportGenerator;

  beforeEach(() => {
    generator = new ReportGenerator(new MetricsEngine());
  });

  describe('generateText', () => {
    it('produces a text report with session name', () => {
      const report = generator.generateText(makeSession());
      expect(report).toContain('Session: Authentication Rewrite');
    });

    it('includes key metrics with seconds granularity', () => {
      const report = generator.generateText(makeSession());
      expect(report).toContain('Unique Worked Time');
      expect(report).toContain('Attention Time');
      expect(report).toContain('Files Touched');
      expect(report).toContain('Context Switches');
      expect(report).toContain('Longest Focus Block');
      // Should show seconds in durations
      expect(report).toMatch(/\d+m \d+s/);
    });

    it('includes top files with time', () => {
      const report = generator.generateText(makeSession());
      expect(report).toContain('src/auth.ts');
      expect(report).toContain('src/token.ts');
      expect(report).toContain('src/login.tsx');
    });

    it('shows (in progress) for sessions without endedAt', () => {
      const session = makeSession();
      delete (session as { endedAt?: number }).endedAt;
      const report = generator.generateText(session);
      expect(report).toContain('(in progress)');
    });

    it('handles empty session without timeline', () => {
      const session: Session = {
        id: 'empty',
        name: 'Empty Session',
        startedAt: 1717232400000,
        endedAt: 1717232400000,
        fileActivities: [],
      };
      const report = generator.generateText(session);
      expect(report).toContain('Empty Session');
      expect(report).toContain('Files Touched ........ 0');
      expect(report).not.toContain('Timeline:');
    });

    it('includes ASCII timeline for sessions with activity', () => {
      const report = generator.generateText(makeSession());
      expect(report).toContain('Timeline:');
      expect(report).toContain('█');
      expect(report).toContain('·');
      expect(report).toContain('│');
    });
  });

  describe('generateMarkdown', () => {
    it('produces markdown with header', () => {
      const report = generator.generateMarkdown(makeSession());
      expect(report).toContain('# Session Report: Authentication Rewrite');
    });

    it('includes a summary table', () => {
      const report = generator.generateMarkdown(makeSession());
      expect(report).toContain('| Metric | Value |');
      expect(report).toContain('| Unique Worked Time |');
      expect(report).toContain('| Attention Time |');
    });

    it('includes top files table', () => {
      const report = generator.generateMarkdown(makeSession());
      expect(report).toContain('## Top Files');
      expect(report).toContain('| File | Time |');
      expect(report).toContain('`src/auth.ts`');
    });

    it('includes timeline section in code block', () => {
      const report = generator.generateMarkdown(makeSession());
      expect(report).toContain('## Timeline');
      expect(report).toContain('```');
    });

    it('shows in-progress indicator for active sessions', () => {
      const session = makeSession();
      delete (session as { endedAt?: number }).endedAt;
      const report = generator.generateMarkdown(session);
      expect(report).toContain('_(in progress)_');
    });
  });

  describe('generateTimeline', () => {
    it('returns null for empty session', () => {
      const session: Session = {
        id: 'empty',
        name: 'Empty',
        startedAt: 0,
        endedAt: 100000,
        fileActivities: [],
      };
      expect(generator.generateTimeline(session)).toBeNull();
    });

    it('returns null for zero-duration session', () => {
      const session: Session = {
        id: 'zero',
        name: 'Zero',
        startedAt: 1000,
        endedAt: 1000,
        fileActivities: [{ path: 'a.ts', segments: [{ start: 1000, end: 1000 }] }],
      };
      expect(generator.generateTimeline(session)).toBeNull();
    });

    it('renders bars for each file', () => {
      const session: Session = {
        id: 'timeline-test',
        name: 'Timeline Test',
        startedAt: 0,
        endedAt: 100000,
        fileActivities: [
          {
            path: 'src/a.ts',
            segments: [{ start: 0, end: 50000 }], // first half
          },
          {
            path: 'src/b.ts',
            segments: [{ start: 50000, end: 100000 }], // second half
          },
        ],
      };

      const timeline = generator.generateTimeline(session, 40)!;
      expect(timeline).toContain('src/a.ts');
      expect(timeline).toContain('src/b.ts');
      expect(timeline).toContain('█');
      expect(timeline).toContain('·');
    });

    it('shows overlapping segments for split-editor visibility', () => {
      const session: Session = {
        id: 'overlap-test',
        name: 'Overlap',
        startedAt: 0,
        endedAt: 100000,
        fileActivities: [
          {
            path: 'src/shared.ts',
            segments: [
              { start: 0, end: 60000 }, // 0-60%
            ],
          },
          {
            path: 'src/other.ts',
            segments: [
              { start: 30000, end: 100000 }, // 30-100%
            ],
          },
        ],
      };

      const timeline = generator.generateTimeline(session, 20)!;
      // Both files should have active characters in their respective ranges
      const lines = timeline.split('\n');
      // Find the file rows (contain │)
      const fileRows = lines.filter((l) => l.includes('│') && !l.includes('┼'));
      expect(fileRows).toHaveLength(2);
    });

    it('truncates long file paths', () => {
      const session: Session = {
        id: 'long-path',
        name: 'Long Path',
        startedAt: 0,
        endedAt: 100000,
        fileActivities: [
          {
            path: 'src/very/deeply/nested/directory/structure/file.ts',
            segments: [{ start: 0, end: 100000 }],
          },
        ],
      };

      const timeline = generator.generateTimeline(session, 30)!;
      expect(timeline).toContain('…');
    });

    it('sorts files by first segment start time', () => {
      const session: Session = {
        id: 'sort-test',
        name: 'Sort',
        startedAt: 0,
        endedAt: 100000,
        fileActivities: [
          {
            path: 'src/second.ts',
            segments: [{ start: 50000, end: 100000 }],
          },
          {
            path: 'src/first.ts',
            segments: [{ start: 0, end: 50000 }],
          },
        ],
      };

      const timeline = generator.generateTimeline(session, 30)!;
      const firstIdx = timeline.indexOf('src/first.ts');
      const secondIdx = timeline.indexOf('src/second.ts');
      expect(firstIdx).toBeLessThan(secondIdx);
    });
  });
});

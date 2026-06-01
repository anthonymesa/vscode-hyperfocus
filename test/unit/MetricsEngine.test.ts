import { describe, it, expect, beforeEach } from 'vitest';
import { MetricsEngine } from '../../src/MetricsEngine';
import { Session } from '../../src/types';

function makeSession(overrides: Partial<Session> = {}): Session {
  return {
    id: 'test-session',
    name: 'Test',
    startedAt: 1000000,
    fileActivities: [],
    ...overrides,
  };
}

describe('MetricsEngine', () => {
  let engine: MetricsEngine;

  beforeEach(() => {
    engine = new MetricsEngine();
  });

  describe('attentionTime', () => {
    it('returns 0 for empty session', () => {
      const session = makeSession();
      expect(engine.attentionTime(session)).toBe(0);
    });

    it('sums all segment durations across files', () => {
      const session = makeSession({
        fileActivities: [
          {
            path: 'src/a.ts',
            segments: [
              { start: 1000, end: 11000 }, // 10s
              { start: 20000, end: 35000 }, // 15s
            ],
          },
          {
            path: 'src/b.ts',
            segments: [
              { start: 11000, end: 21000 }, // 10s
            ],
          },
        ],
      });

      expect(engine.attentionTime(session)).toBe(35000); // 10 + 15 + 10 = 35s
    });

    it('double-counts overlapping segments from different files', () => {
      const session = makeSession({
        fileActivities: [
          {
            path: 'src/a.ts',
            segments: [{ start: 0, end: 30000 }], // 30s
          },
          {
            path: 'src/b.ts',
            segments: [{ start: 15000, end: 45000 }], // 30s (overlaps a.ts by 15s)
          },
        ],
      });

      // Attention time counts both fully: 30 + 30 = 60s
      expect(engine.attentionTime(session)).toBe(60000);
    });
  });

  describe('uniqueWorkedTime', () => {
    it('returns 0 for empty session', () => {
      const session = makeSession();
      expect(engine.uniqueWorkedTime(session)).toBe(0);
    });

    it('sums non-overlapping segments directly', () => {
      const session = makeSession({
        fileActivities: [
          {
            path: 'src/a.ts',
            segments: [{ start: 0, end: 10000 }], // 10s
          },
          {
            path: 'src/b.ts',
            segments: [{ start: 20000, end: 30000 }], // 10s
          },
        ],
      });

      expect(engine.uniqueWorkedTime(session)).toBe(20000);
    });

    it('merges overlapping segments from different files', () => {
      const session = makeSession({
        fileActivities: [
          {
            path: 'src/a.ts',
            segments: [{ start: 0, end: 30000 }], // 0-30s
          },
          {
            path: 'src/b.ts',
            segments: [{ start: 15000, end: 45000 }], // 15-45s (overlaps)
          },
        ],
      });

      // Merged: 0-45s = 45s
      expect(engine.uniqueWorkedTime(session)).toBe(45000);
    });

    it('handles fully nested segments', () => {
      const session = makeSession({
        fileActivities: [
          {
            path: 'src/outer.ts',
            segments: [{ start: 0, end: 60000 }], // 0-60s
          },
          {
            path: 'src/inner.ts',
            segments: [{ start: 10000, end: 20000 }], // 10-20s (fully inside outer)
          },
        ],
      });

      // Merged: 0-60s = 60s
      expect(engine.uniqueWorkedTime(session)).toBe(60000);
    });

    it('handles complex multi-file overlap scenario', () => {
      // Simulates split-editor where same file is tracked in two panes
      const session = makeSession({
        fileActivities: [
          {
            path: 'src/main.ts',
            segments: [
              { start: 0, end: 20000 }, // 0-20s
              { start: 40000, end: 55000 }, // 40-55s
            ],
          },
          {
            path: 'src/auth.ts',
            segments: [
              { start: 15000, end: 45000 }, // 15-45s
            ],
          },
        ],
      });

      // Merged: 0-55s (0-20 + 15-45 merges to 0-45, then 40-55 extends to 0-55)
      expect(engine.uniqueWorkedTime(session)).toBe(55000);
    });
  });

  describe('contextSwitches', () => {
    it('returns 0 for empty session', () => {
      const session = makeSession();
      expect(engine.contextSwitches(session)).toBe(0);
    });

    it('returns 0 for single file', () => {
      const session = makeSession({
        fileActivities: [
          {
            path: 'src/a.ts',
            segments: [
              { start: 0, end: 10000 },
              { start: 20000, end: 30000 },
            ],
          },
        ],
      });

      expect(engine.contextSwitches(session)).toBe(0);
    });

    it('counts transitions between different files', () => {
      const session = makeSession({
        fileActivities: [
          {
            path: 'src/a.ts',
            segments: [
              { start: 0, end: 10000 }, // first
              { start: 20000, end: 30000 }, // third (back to a)
            ],
          },
          {
            path: 'src/b.ts',
            segments: [
              { start: 10000, end: 20000 }, // second
              { start: 30000, end: 40000 }, // fourth
            ],
          },
        ],
      });

      // Order: a, b, a, b → 3 switches
      expect(engine.contextSwitches(session)).toBe(3);
    });

    it('does not count consecutive segments of same file as switch', () => {
      const session = makeSession({
        fileActivities: [
          {
            path: 'src/a.ts',
            segments: [
              { start: 0, end: 10000 },
              { start: 10000, end: 20000 }, // consecutive same file
            ],
          },
          {
            path: 'src/b.ts',
            segments: [{ start: 20000, end: 30000 }],
          },
        ],
      });

      // Order: a, a, b → 1 switch
      expect(engine.contextSwitches(session)).toBe(1);
    });
  });

  describe('longestFocusBlock', () => {
    it('returns 0 for empty session', () => {
      const session = makeSession();
      expect(engine.longestFocusBlock(session)).toBe(0);
    });

    it('finds the longest single segment', () => {
      const session = makeSession({
        fileActivities: [
          {
            path: 'src/a.ts',
            segments: [
              { start: 0, end: 10000 }, // 10s
              { start: 20000, end: 52000 }, // 32s ← longest
            ],
          },
          {
            path: 'src/b.ts',
            segments: [
              { start: 10000, end: 20000 }, // 10s
            ],
          },
        ],
      });

      expect(engine.longestFocusBlock(session)).toBe(32000);
    });

    it('handles single segment', () => {
      const session = makeSession({
        fileActivities: [
          {
            path: 'src/only.ts',
            segments: [{ start: 0, end: 120000 }],
          },
        ],
      });

      expect(engine.longestFocusBlock(session)).toBe(120000);
    });
  });

  describe('topFiles', () => {
    it('returns empty array for empty session', () => {
      const session = makeSession();
      expect(engine.topFiles(session)).toEqual([]);
    });

    it('ranks files by total attention time descending', () => {
      const session = makeSession({
        fileActivities: [
          {
            path: 'src/small.ts',
            segments: [{ start: 0, end: 5000 }], // 5s
          },
          {
            path: 'src/large.ts',
            segments: [
              { start: 10000, end: 40000 }, // 30s
              { start: 50000, end: 70000 }, // 20s
            ],
          },
          {
            path: 'src/medium.ts',
            segments: [{ start: 5000, end: 20000 }], // 15s
          },
        ],
      });

      const ranked = engine.topFiles(session);
      expect(ranked).toHaveLength(3);
      expect(ranked[0].path).toBe('src/large.ts');
      expect(ranked[0].totalTime).toBe(50000);
      expect(ranked[1].path).toBe('src/medium.ts');
      expect(ranked[1].totalTime).toBe(15000);
      expect(ranked[2].path).toBe('src/small.ts');
      expect(ranked[2].totalTime).toBe(5000);
    });

    it('limits results to n', () => {
      const session = makeSession({
        fileActivities: [
          { path: 'a.ts', segments: [{ start: 0, end: 50000 }] },
          { path: 'b.ts', segments: [{ start: 0, end: 40000 }] },
          { path: 'c.ts', segments: [{ start: 0, end: 30000 }] },
          { path: 'd.ts', segments: [{ start: 0, end: 20000 }] },
          { path: 'e.ts', segments: [{ start: 0, end: 10000 }] },
        ],
      });

      const top3 = engine.topFiles(session, 3);
      expect(top3).toHaveLength(3);
      expect(top3[0].path).toBe('a.ts');
      expect(top3[2].path).toBe('c.ts');
    });
  });

  describe('computeAll', () => {
    it('returns all metrics at once', () => {
      const session = makeSession({
        fileActivities: [
          {
            path: 'src/main.ts',
            segments: [
              { start: 0, end: 20000 },
              { start: 40000, end: 60000 },
            ],
          },
          {
            path: 'src/auth.ts',
            segments: [{ start: 20000, end: 40000 }],
          },
        ],
      });

      const metrics = engine.computeAll(session);

      expect(metrics.attentionTime).toBe(60000); // 20+20+20
      expect(metrics.uniqueWorkedTime).toBe(60000); // 0-60 continuous
      expect(metrics.contextSwitches).toBe(2); // main→auth→main
      expect(metrics.longestFocusBlock).toBe(20000);
      expect(metrics.filesTouched).toBe(2);
    });
  });
});

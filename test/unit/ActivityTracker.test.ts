import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { FileActivity, Session, TimeSegment } from '../../src/types';
import { SessionManager } from '../../src/SessionManager';
import { StorageProvider } from '../../src/StorageProvider';
import { ActivityProvider } from '../../src/ActivityProvider';
import { ExtensionState } from '../../src/types';

// --- Mocks ---

class MockStorageProvider implements StorageProvider {
  private state: ExtensionState = { activeSessionId: null, status: null };
  private sessions: Map<string, Session> = new Map();

  async initialize(): Promise<void> {}
  async loadState(): Promise<ExtensionState> {
    return { ...this.state };
  }
  async saveState(state: ExtensionState): Promise<void> {
    this.state = { ...state };
  }
  async loadSession(id: string): Promise<Session | undefined> {
    const s = this.sessions.get(id);
    return s ? JSON.parse(JSON.stringify(s)) : undefined;
  }
  async saveSession(session: Session): Promise<void> {
    this.sessions.set(session.id, JSON.parse(JSON.stringify(session)));
  }
  async listSessionIds(): Promise<string[]> {
    return Array.from(this.sessions.keys());
  }
  async deleteSession(id: string): Promise<void> {
    this.sessions.delete(id);
  }
}

class MockActivityProvider implements ActivityProvider {
  active = true;
  isUserActive(): boolean {
    return this.active;
  }
}

// Mock vscode module
const mockDisposables: Array<{ dispose: () => void }> = [];
const visibleEditorsChangeListeners: Array<(editors: unknown[]) => void> = [];
const windowStateListeners: Array<(state: { focused: boolean }) => void> = [];

let mockVisibleTextEditors: unknown[] = [];

vi.mock('vscode', () => ({
  window: {
    onDidChangeVisibleTextEditors: (listener: (editors: unknown[]) => void) => {
      visibleEditorsChangeListeners.push(listener);
      const disposable = {
        dispose: () => {
          const idx = visibleEditorsChangeListeners.indexOf(listener);
          if (idx >= 0) visibleEditorsChangeListeners.splice(idx, 1);
        },
      };
      mockDisposables.push(disposable);
      return disposable;
    },
    onDidChangeWindowState: (listener: (state: { focused: boolean }) => void) => {
      windowStateListeners.push(listener);
      const disposable = {
        dispose: () => {
          const idx = windowStateListeners.indexOf(listener);
          if (idx >= 0) windowStateListeners.splice(idx, 1);
        },
      };
      mockDisposables.push(disposable);
      return disposable;
    },
    get visibleTextEditors() {
      return mockVisibleTextEditors;
    },
  },
  StatusBarAlignment: { Left: 1, Right: 2 },
}));

// Import after mock
import { ActivityTracker } from '../../src/ActivityTracker';

// Helpers
function makeEditor(fsPath: string, scheme = 'file') {
  return {
    document: {
      uri: { scheme, fsPath },
    },
  };
}

function simulateVisibleEditorsChange(editors: unknown[]) {
  mockVisibleTextEditors = editors;
  for (const listener of visibleEditorsChangeListeners) {
    listener(editors);
  }
}

function simulateWindowState(focused: boolean) {
  for (const listener of windowStateListeners) {
    listener({ focused });
  }
}

describe('ActivityTracker', () => {
  let storage: MockStorageProvider;
  let sessionManager: SessionManager;
  let activityProvider: MockActivityProvider;
  let tracker: ActivityTracker;

  beforeEach(async () => {
    vi.useFakeTimers();
    visibleEditorsChangeListeners.length = 0;
    windowStateListeners.length = 0;
    mockDisposables.length = 0;
    mockVisibleTextEditors = [];

    storage = new MockStorageProvider();
    sessionManager = new SessionManager(storage);
    activityProvider = new MockActivityProvider();

    // Create and start a session
    await sessionManager.createSession('Test Session');

    tracker = new ActivityTracker(sessionManager, activityProvider, '/workspace', 5000);
    tracker.start();
  });

  afterEach(() => {
    tracker.dispose();
    vi.useRealTimers();
  });

  describe('visible editor tracking', () => {
    it('creates a segment when a visible editor is removed', () => {
      const editor1 = makeEditor('/workspace/src/main.ts');
      simulateVisibleEditorsChange([editor1]);

      // Advance time 10 seconds
      vi.advanceTimersByTime(10_000);

      // Editor no longer visible
      simulateVisibleEditorsChange([]);

      const session = sessionManager.getActiveSession()!;
      expect(session.fileActivities).toHaveLength(1);
      expect(session.fileActivities[0].path).toBe('src/main.ts');
      expect(session.fileActivities[0].segments).toHaveLength(1);
      expect(
        session.fileActivities[0].segments[0].end - session.fileActivities[0].segments[0].start,
      ).toBe(10_000);
    });

    it('tracks multiple visible editors concurrently', () => {
      const editorA = makeEditor('/workspace/src/left.ts');
      const editorB = makeEditor('/workspace/src/right.ts');
      simulateVisibleEditorsChange([editorA, editorB]);

      vi.advanceTimersByTime(15_000);

      // Both become invisible
      simulateVisibleEditorsChange([]);

      const session = sessionManager.getActiveSession()!;
      expect(session.fileActivities).toHaveLength(2);

      const leftActivity = session.fileActivities.find((fa) => fa.path === 'src/left.ts');
      const rightActivity = session.fileActivities.find((fa) => fa.path === 'src/right.ts');

      expect(leftActivity!.segments[0].end - leftActivity!.segments[0].start).toBe(15_000);
      expect(rightActivity!.segments[0].end - rightActivity!.segments[0].start).toBe(15_000);
    });

    it('closes segment only for editors that are no longer visible', () => {
      const editorA = makeEditor('/workspace/src/stays.ts');
      const editorB = makeEditor('/workspace/src/leaves.ts');
      simulateVisibleEditorsChange([editorA, editorB]);

      vi.advanceTimersByTime(10_000);

      // editorB closes, editorA stays
      simulateVisibleEditorsChange([editorA]);

      const session = sessionManager.getActiveSession()!;
      // leaves.ts should have a closed segment
      const leavesActivity = session.fileActivities.find((fa) => fa.path === 'src/leaves.ts');
      expect(leavesActivity).toBeDefined();
      expect(leavesActivity!.segments).toHaveLength(1);
      expect(leavesActivity!.segments[0].end - leavesActivity!.segments[0].start).toBe(10_000);

      // stays.ts should NOT have a closed segment yet (still open)
      const staysActivity = session.fileActivities.find((fa) => fa.path === 'src/stays.ts');
      expect(staysActivity).toBeUndefined();
    });

    it('resolves workspace-relative paths', () => {
      const editor = makeEditor('/workspace/src/deep/nested/file.ts');
      simulateVisibleEditorsChange([editor]);

      vi.advanceTimersByTime(6000);
      simulateVisibleEditorsChange([]);

      const session = sessionManager.getActiveSession()!;
      expect(session.fileActivities[0].path).toBe('src/deep/nested/file.ts');
    });

    it('handles untitled files with synthetic identifiers', () => {
      const editor = makeEditor('Untitled-1', 'untitled');
      simulateVisibleEditorsChange([editor]);

      vi.advanceTimersByTime(6000);
      simulateVisibleEditorsChange([]);

      const session = sessionManager.getActiveSession()!;
      expect(session.fileActivities[0].path).toBe('untitled:Untitled-1');
    });

    it('accumulates multiple segments for the same file', () => {
      const editorA = makeEditor('/workspace/src/main.ts');
      const editorB = makeEditor('/workspace/src/other.ts');

      // First: main.ts visible
      simulateVisibleEditorsChange([editorA]);
      vi.advanceTimersByTime(8000);

      // Switch to other.ts only
      simulateVisibleEditorsChange([editorB]);
      vi.advanceTimersByTime(7000);

      // Switch back to main.ts
      simulateVisibleEditorsChange([editorA]);
      vi.advanceTimersByTime(12000);

      // Close all
      simulateVisibleEditorsChange([]);

      const session = sessionManager.getActiveSession()!;
      const mainActivity = session.fileActivities.find((fa) => fa.path === 'src/main.ts');
      expect(mainActivity).toBeDefined();
      expect(mainActivity!.segments).toHaveLength(2);
    });

    it('does not open duplicate segments for already-visible files', () => {
      const editor = makeEditor('/workspace/src/stable.ts');
      simulateVisibleEditorsChange([editor]);
      vi.advanceTimersByTime(5000);

      // Re-fire with same editor (no-op)
      simulateVisibleEditorsChange([editor]);
      vi.advanceTimersByTime(5000);

      simulateVisibleEditorsChange([]);

      const session = sessionManager.getActiveSession()!;
      const activity = session.fileActivities.find((fa) => fa.path === 'src/stable.ts');
      expect(activity).toBeDefined();
      // Should be one continuous segment, not two
      expect(activity!.segments).toHaveLength(1);
      expect(activity!.segments[0].end - activity!.segments[0].start).toBe(10_000);
    });
  });

  describe('noise filtering (FR-10)', () => {
    it('discards segments shorter than 5 seconds', () => {
      const editor = makeEditor('/workspace/src/noise.ts');
      simulateVisibleEditorsChange([editor]);

      // Only 3 seconds — below threshold
      vi.advanceTimersByTime(3000);

      simulateVisibleEditorsChange([]);

      const session = sessionManager.getActiveSession()!;
      const noiseActivity = session.fileActivities.find((fa) => fa.path === 'src/noise.ts');
      expect(noiseActivity).toBeUndefined();
    });

    it('keeps segments at exactly the threshold', () => {
      const editor = makeEditor('/workspace/src/exact.ts');
      simulateVisibleEditorsChange([editor]);

      vi.advanceTimersByTime(5000);

      simulateVisibleEditorsChange([]);

      const session = sessionManager.getActiveSession()!;
      const activity = session.fileActivities.find((fa) => fa.path === 'src/exact.ts');
      expect(activity).toBeDefined();
      expect(activity!.segments).toHaveLength(1);
    });
  });

  describe('window focus/blur (FR-7)', () => {
    it('closes all segments on window blur', () => {
      const editorA = makeEditor('/workspace/src/left.ts');
      const editorB = makeEditor('/workspace/src/right.ts');
      simulateVisibleEditorsChange([editorA, editorB]);

      vi.advanceTimersByTime(15_000);

      simulateWindowState(false); // blur

      const session = sessionManager.getActiveSession()!;
      expect(session.fileActivities).toHaveLength(2);
      for (const activity of session.fileActivities) {
        expect(activity.segments[0].end - activity.segments[0].start).toBe(15_000);
      }
    });

    it('opens new segments on window refocus for all visible editors', () => {
      const editorA = makeEditor('/workspace/src/left.ts');
      const editorB = makeEditor('/workspace/src/right.ts');
      mockVisibleTextEditors = [editorA, editorB];

      simulateVisibleEditorsChange([editorA, editorB]);
      vi.advanceTimersByTime(10_000);

      // Blur
      simulateWindowState(false);

      // Some time passes while blurred (not tracked)
      vi.advanceTimersByTime(60_000);

      // Refocus
      simulateWindowState(true);
      vi.advanceTimersByTime(8000);

      // Close by removing visible editors
      simulateVisibleEditorsChange([]);

      const session = sessionManager.getActiveSession()!;
      const leftActivity = session.fileActivities.find((fa) => fa.path === 'src/left.ts');
      expect(leftActivity).toBeDefined();
      expect(leftActivity!.segments).toHaveLength(2);
      expect(leftActivity!.segments[0].end - leftActivity!.segments[0].start).toBe(10_000);
      expect(leftActivity!.segments[1].end - leftActivity!.segments[1].start).toBe(8000);
    });

    it('does not track during blur', () => {
      simulateWindowState(false);

      const editor = makeEditor('/workspace/src/blur.ts');
      simulateVisibleEditorsChange([editor]);

      vi.advanceTimersByTime(20_000);
      simulateVisibleEditorsChange([]);

      const session = sessionManager.getActiveSession()!;
      expect(session.fileActivities).toHaveLength(0);
    });
  });

  describe('session state interaction', () => {
    it('does not track when session is not active', async () => {
      await sessionManager.pauseSession();

      const editor = makeEditor('/workspace/src/paused.ts');
      simulateVisibleEditorsChange([editor]);

      vi.advanceTimersByTime(10_000);
      simulateVisibleEditorsChange([]);

      const session = sessionManager.getActiveSession()!;
      expect(session.fileActivities).toHaveLength(0);
    });

    it('closeCurrentSegment stops tracking all files', () => {
      const editorA = makeEditor('/workspace/src/left.ts');
      const editorB = makeEditor('/workspace/src/right.ts');
      simulateVisibleEditorsChange([editorA, editorB]);

      vi.advanceTimersByTime(8000);
      tracker.closeCurrentSegment();

      const session = sessionManager.getActiveSession()!;
      expect(session.fileActivities).toHaveLength(2);
      for (const activity of session.fileActivities) {
        expect(activity.segments[0].end - activity.segments[0].start).toBe(8000);
      }
    });

    it('resumeTracking re-opens segments for visible editors', () => {
      const editorA = makeEditor('/workspace/src/left.ts');
      const editorB = makeEditor('/workspace/src/right.ts');
      mockVisibleTextEditors = [editorA, editorB];

      simulateVisibleEditorsChange([editorA, editorB]);
      vi.advanceTimersByTime(6000);
      tracker.closeCurrentSegment();

      // Simulate resume
      tracker.resumeTracking();
      vi.advanceTimersByTime(7000);
      tracker.closeCurrentSegment();

      const session = sessionManager.getActiveSession()!;
      const leftActivity = session.fileActivities.find((fa) => fa.path === 'src/left.ts');
      expect(leftActivity).toBeDefined();
      expect(leftActivity!.segments).toHaveLength(2);
    });
  });

  describe('excluded paths', () => {
    it('does not track .hyperfocus/ files', () => {
      const editor = makeEditor('/workspace/.hyperfocus/state.json');
      simulateVisibleEditorsChange([editor]);

      vi.advanceTimersByTime(10_000);
      simulateVisibleEditorsChange([]);

      const session = sessionManager.getActiveSession()!;
      expect(session.fileActivities).toHaveLength(0);
    });

    it('tracks normal files alongside excluded ones', () => {
      const normalEditor = makeEditor('/workspace/src/normal.ts');
      const excludedEditor = makeEditor('/workspace/.hyperfocus/state.json');
      simulateVisibleEditorsChange([normalEditor, excludedEditor]);

      vi.advanceTimersByTime(10_000);
      simulateVisibleEditorsChange([]);

      const session = sessionManager.getActiveSession()!;
      expect(session.fileActivities).toHaveLength(1);
      expect(session.fileActivities[0].path).toBe('src/normal.ts');
    });
  });

  describe('ActivityProvider integration', () => {
    it('discards segment when activity provider says user is inactive', () => {
      const editor = makeEditor('/workspace/src/inactive.ts');
      simulateVisibleEditorsChange([editor]);

      vi.advanceTimersByTime(10_000);

      // Mark user as inactive before segment closes
      activityProvider.active = false;

      simulateVisibleEditorsChange([]);

      const session = sessionManager.getActiveSession()!;
      const activity = session.fileActivities.find((fa) => fa.path === 'src/inactive.ts');
      expect(activity).toBeUndefined();
    });
  });

  describe('periodic flush', () => {
    it('flushes to storage on interval', async () => {
      const flushSpy = vi.spyOn(sessionManager, 'flush');

      vi.advanceTimersByTime(30_000);

      expect(flushSpy).toHaveBeenCalled();
    });
  });

  describe('dispose', () => {
    it('closes all open segments on dispose', () => {
      const editorA = makeEditor('/workspace/src/left.ts');
      const editorB = makeEditor('/workspace/src/right.ts');
      simulateVisibleEditorsChange([editorA, editorB]);
      vi.advanceTimersByTime(10_000);

      tracker.dispose();

      const session = sessionManager.getActiveSession()!;
      expect(session.fileActivities).toHaveLength(2);
      for (const activity of session.fileActivities) {
        expect(activity.segments[0].end - activity.segments[0].start).toBe(10_000);
      }
    });
  });
});

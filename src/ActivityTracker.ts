import * as vscode from 'vscode';
import { FileActivity, TimeSegment } from './types';
import { SessionManager } from './SessionManager';
import { ActivityProvider } from './ActivityProvider';
import { resolveFilePath } from './util/paths';
import { filterNoise } from './util/time';

/**
 * Tracks all visible editors and window state to produce TimeSegment records.
 * Segments are attached to the active session via SessionManager.
 *
 * Tracks ALL visible editors concurrently (split panes), not just the focused one.
 * This produces overlapping segments which the MetricsEngine resolves via mergeSegments()
 * to compute accurate Unique Worked Time vs. Attention Time.
 *
 * Handles:
 * - Visible editor changes — concurrent tracking of all visible panes (FR-12)
 * - Window blur/focus (FR-7)
 * - Untitled files with synthetic identifiers (FR-11)
 * - 5s minimum segment threshold (FR-10)
 * - Periodic flush to guard against crash data loss
 */
export class ActivityTracker implements vscode.Disposable {
  private readonly sessionManager: SessionManager;
  private readonly activityProvider: ActivityProvider;
  private readonly workspaceRoot: string | undefined;
  private readonly minSegmentDuration: number;

  private disposables: vscode.Disposable[] = [];
  private flushInterval: ReturnType<typeof setInterval> | null = null;

  // Map of filePath → segment start time for all currently visible editors
  private openSegments: Map<string, number> = new Map();
  private windowFocused: boolean = true;

  private static readonly FLUSH_INTERVAL_MS = 30_000; // 30s

  constructor(
    sessionManager: SessionManager,
    activityProvider: ActivityProvider,
    workspaceRoot: string | undefined,
    minSegmentDuration: number = 5000,
  ) {
    this.sessionManager = sessionManager;
    this.activityProvider = activityProvider;
    this.workspaceRoot = workspaceRoot;
    this.minSegmentDuration = minSegmentDuration;
  }

  /**
   * Start listening to editor/window events.
   */
  start(): void {
    // Visible editors change (split views open/close)
    this.disposables.push(
      vscode.window.onDidChangeVisibleTextEditors((editors) => {
        this.handleVisibleEditorsChange(editors);
      }),
    );

    // Window focus/blur
    this.disposables.push(
      vscode.window.onDidChangeWindowState((state) => {
        this.handleWindowStateChange(state.focused);
      }),
    );

    // Periodic flush
    this.flushInterval = setInterval(() => {
      this.flush();
    }, ActivityTracker.FLUSH_INTERVAL_MS);

    // Initialize with currently visible editors if a session is already active
    if (this.sessionManager.isTracking() && this.windowFocused) {
      const editors = vscode.window.visibleTextEditors;
      this.openSegmentsForEditors(editors);
    }
  }

  /**
   * Close all open segments (e.g., when session is paused or ended).
   */
  closeCurrentSegment(): void {
    this.closeAllSegments();
  }

  /**
   * Resume tracking after a pause (re-open segments for all visible editors).
   */
  resumeTracking(): void {
    if (this.sessionManager.isTracking() && this.windowFocused) {
      const editors = vscode.window.visibleTextEditors;
      this.openSegmentsForEditors(editors);
    }
  }

  /**
   * Flush current session data to storage.
   */
  async flush(): Promise<void> {
    await this.sessionManager.flush();
  }

  dispose(): void {
    this.closeAllSegments();
    if (this.flushInterval) {
      clearInterval(this.flushInterval);
      this.flushInterval = null;
    }
    for (const d of this.disposables) {
      d.dispose();
    }
    this.disposables = [];
  }

  private handleVisibleEditorsChange(editors: readonly vscode.TextEditor[]): void {
    if (!this.sessionManager.isTracking()) return;
    if (!this.windowFocused) return;

    // Resolve paths for new visible set
    const newVisiblePaths = new Set<string>();
    const pathToEditor = new Map<string, vscode.TextEditor>();
    for (const editor of editors) {
      const filePath = resolveFilePath(editor.document.uri, this.workspaceRoot);
      if (!this.isExcludedPath(filePath)) {
        newVisiblePaths.add(filePath);
        pathToEditor.set(filePath, editor);
      }
    }

    // Close segments for files no longer visible
    for (const [filePath] of this.openSegments) {
      if (!newVisiblePaths.has(filePath)) {
        this.closeSegmentForPath(filePath);
      }
    }

    // Open segments for newly visible files
    for (const filePath of newVisiblePaths) {
      if (!this.openSegments.has(filePath)) {
        this.openSegments.set(filePath, Date.now());
      }
    }
  }

  private handleWindowStateChange(focused: boolean): void {
    if (!this.sessionManager.isTracking()) return;

    if (!focused && this.windowFocused) {
      // Window lost focus — close all open segments
      this.windowFocused = false;
      this.closeAllSegments();
    } else if (focused && !this.windowFocused) {
      // Window regained focus — open segments for all visible editors
      this.windowFocused = true;
      const editors = vscode.window.visibleTextEditors;
      this.openSegmentsForEditors(editors);
    }
  }

  private openSegmentsForEditors(editors: readonly vscode.TextEditor[]): void {
    for (const editor of editors) {
      const filePath = resolveFilePath(editor.document.uri, this.workspaceRoot);
      if (!this.isExcludedPath(filePath) && !this.openSegments.has(filePath)) {
        this.openSegments.set(filePath, Date.now());
      }
    }
  }

  private closeSegmentForPath(filePath: string): void {
    const startTime = this.openSegments.get(filePath);
    if (startTime === undefined) return;

    this.openSegments.delete(filePath);

    // Check activity provider
    if (!this.activityProvider.isUserActive()) return;

    const now = Date.now();
    const segment: TimeSegment = { start: startTime, end: now };

    // Apply minimum duration threshold (FR-10)
    const filtered = filterNoise([segment], this.minSegmentDuration);
    if (filtered.length > 0) {
      this.appendSegment(filePath, filtered[0]);
    }
  }

  private closeAllSegments(): void {
    // Collect paths first to avoid mutating map during iteration
    const paths = [...this.openSegments.keys()];
    for (const filePath of paths) {
      this.closeSegmentForPath(filePath);
    }
  }

  private isExcludedPath(filePath: string): boolean {
    return filePath.startsWith('.hyperfocus/') || filePath.startsWith('.hyperfocus\\');
  }

  private appendSegment(filePath: string, segment: TimeSegment): void {
    const session = this.sessionManager.getActiveSession();
    if (!session) return;

    // Find or create FileActivity for this path
    let activity = session.fileActivities.find((fa) => fa.path === filePath);
    if (!activity) {
      activity = { path: filePath, segments: [] } satisfies FileActivity;
      session.fileActivities.push(activity);
    }

    activity.segments.push(segment);
  }
}

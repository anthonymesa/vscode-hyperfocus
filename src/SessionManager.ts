import * as crypto from 'crypto';
import { Session, SessionStatus, ExtensionState } from './types';
import { StorageProvider } from './StorageProvider';

/**
 * Manages session lifecycle: create, start, pause, resume, end.
 * Enforces single-active-session constraint.
 */
export class SessionManager {
  private storage: StorageProvider;
  private currentSession: Session | null = null;
  private currentStatus: SessionStatus | null = null;

  constructor(storage: StorageProvider) {
    this.storage = storage;
  }

  /**
   * Restore state from storage on activation (handles restart persistence).
   * Returns the active/paused session if one exists.
   */
  async restore(): Promise<{ session: Session; status: SessionStatus } | null> {
    const state = await this.storage.loadState();
    if (!state.activeSessionId || !state.status) {
      return null;
    }

    const session = await this.storage.loadSession(state.activeSessionId);
    if (!session) {
      // Orphaned state — clean up
      await this.storage.saveState({ activeSessionId: null, status: null });
      return null;
    }

    this.currentSession = session;
    this.currentStatus = state.status;
    return { session, status: state.status };
  }

  /**
   * Create and start a new named session.
   * Throws if a session is already active/paused.
   */
  async createSession(name: string): Promise<Session> {
    if (this.currentSession && this.currentStatus !== 'ended') {
      throw new Error('A session is already active. End it before starting a new one.');
    }

    const session: Session = {
      id: crypto.randomUUID(),
      name,
      startedAt: Date.now(),
      fileActivities: [],
    };

    this.currentSession = session;
    this.currentStatus = 'active';

    await this.storage.saveSession(session);
    await this.persistState();

    return session;
  }

  /**
   * Pause the currently active session.
   */
  async pauseSession(): Promise<Session> {
    if (!this.currentSession || this.currentStatus !== 'active') {
      throw new Error('No active session to pause.');
    }

    this.currentStatus = 'paused';
    await this.persistState();

    return this.currentSession;
  }

  /**
   * Resume a paused session.
   */
  async resumeSession(): Promise<Session> {
    if (!this.currentSession || this.currentStatus !== 'paused') {
      throw new Error('No paused session to resume.');
    }

    this.currentStatus = 'active';
    await this.persistState();

    return this.currentSession;
  }

  /**
   * End the current session (active or paused).
   */
  async endSession(): Promise<Session> {
    if (!this.currentSession || this.currentStatus === 'ended' || !this.currentStatus) {
      throw new Error('No active or paused session to end.');
    }

    this.currentSession.endedAt = Date.now();
    this.currentStatus = 'ended';

    await this.storage.saveSession(this.currentSession);
    await this.storage.saveState({ activeSessionId: null, status: null });

    const ended = this.currentSession;
    this.currentSession = null;
    this.currentStatus = null;

    return ended;
  }

  /**
   * Get the current session (if any).
   */
  getActiveSession(): Session | null {
    return this.currentSession;
  }

  /**
   * Get the current session status.
   */
  getStatus(): SessionStatus | null {
    return this.currentStatus;
  }

  /**
   * Check if tracking should be recording segments.
   */
  isTracking(): boolean {
    return this.currentStatus === 'active';
  }

  /**
   * Persist current session data to storage (called periodically by tracker).
   */
  async flush(): Promise<void> {
    if (this.currentSession) {
      await this.storage.saveSession(this.currentSession);
    }
  }

  /**
   * List all stored session IDs.
   */
  async listSessionIds(): Promise<string[]> {
    return this.storage.listSessionIds();
  }

  /**
   * Load a session by ID (for reporting).
   */
  async loadSession(id: string): Promise<Session | undefined> {
    return this.storage.loadSession(id);
  }

  private async persistState(): Promise<void> {
    const state: ExtensionState = {
      activeSessionId: this.currentSession?.id ?? null,
      status: this.currentStatus,
    };
    await this.storage.saveState(state);
  }
}

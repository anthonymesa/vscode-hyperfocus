import { describe, it, expect, beforeEach } from 'vitest';
import { SessionManager } from '../../src/SessionManager';
import { StorageProvider } from '../../src/StorageProvider';
import { Session, ExtensionState } from '../../src/types';

/**
 * In-memory StorageProvider for testing.
 */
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
    return s ? { ...s } : undefined;
  }

  async saveSession(session: Session): Promise<void> {
    this.sessions.set(session.id, { ...session });
  }

  async listSessionIds(): Promise<string[]> {
    return Array.from(this.sessions.keys());
  }

  async deleteSession(id: string): Promise<void> {
    this.sessions.delete(id);
  }
}

describe('SessionManager', () => {
  let storage: MockStorageProvider;
  let manager: SessionManager;

  beforeEach(() => {
    storage = new MockStorageProvider();
    manager = new SessionManager(storage);
  });

  describe('createSession', () => {
    it('creates a new session with the given name', async () => {
      const session = await manager.createSession('Test Session');

      expect(session.name).toBe('Test Session');
      expect(session.id).toBeTruthy();
      expect(session.startedAt).toBeGreaterThan(0);
      expect(session.endedAt).toBeUndefined();
      expect(session.fileActivities).toEqual([]);
    });

    it('sets status to active after creation', async () => {
      await manager.createSession('Test');

      expect(manager.getStatus()).toBe('active');
      expect(manager.isTracking()).toBe(true);
    });

    it('persists the session to storage', async () => {
      const session = await manager.createSession('Persisted');

      const loaded = await storage.loadSession(session.id);
      expect(loaded).toBeDefined();
      expect(loaded!.name).toBe('Persisted');
    });

    it('persists state with active session ID', async () => {
      const session = await manager.createSession('State Test');

      const state = await storage.loadState();
      expect(state.activeSessionId).toBe(session.id);
      expect(state.status).toBe('active');
    });

    it('throws if a session is already active', async () => {
      await manager.createSession('First');

      await expect(manager.createSession('Second')).rejects.toThrow('A session is already active');
    });

    it('throws if a session is paused', async () => {
      await manager.createSession('First');
      await manager.pauseSession();

      await expect(manager.createSession('Second')).rejects.toThrow('A session is already active');
    });
  });

  describe('pauseSession', () => {
    it('pauses an active session', async () => {
      await manager.createSession('Test');

      const session = await manager.pauseSession();

      expect(session.name).toBe('Test');
      expect(manager.getStatus()).toBe('paused');
      expect(manager.isTracking()).toBe(false);
    });

    it('persists paused state', async () => {
      await manager.createSession('Test');
      await manager.pauseSession();

      const state = await storage.loadState();
      expect(state.status).toBe('paused');
    });

    it('throws if no active session', async () => {
      await expect(manager.pauseSession()).rejects.toThrow('No active session to pause');
    });

    it('throws if already paused', async () => {
      await manager.createSession('Test');
      await manager.pauseSession();

      await expect(manager.pauseSession()).rejects.toThrow('No active session to pause');
    });
  });

  describe('resumeSession', () => {
    it('resumes a paused session', async () => {
      await manager.createSession('Test');
      await manager.pauseSession();

      const session = await manager.resumeSession();

      expect(session.name).toBe('Test');
      expect(manager.getStatus()).toBe('active');
      expect(manager.isTracking()).toBe(true);
    });

    it('persists resumed state', async () => {
      await manager.createSession('Test');
      await manager.pauseSession();
      await manager.resumeSession();

      const state = await storage.loadState();
      expect(state.status).toBe('active');
    });

    it('throws if no paused session', async () => {
      await expect(manager.resumeSession()).rejects.toThrow('No paused session to resume');
    });

    it('throws if session is active (not paused)', async () => {
      await manager.createSession('Test');

      await expect(manager.resumeSession()).rejects.toThrow('No paused session to resume');
    });
  });

  describe('endSession', () => {
    it('ends an active session', async () => {
      await manager.createSession('Test');

      const session = await manager.endSession();

      expect(session.name).toBe('Test');
      expect(session.endedAt).toBeGreaterThan(0);
      expect(manager.getStatus()).toBeNull();
      expect(manager.getActiveSession()).toBeNull();
    });

    it('ends a paused session', async () => {
      await manager.createSession('Test');
      await manager.pauseSession();

      const session = await manager.endSession();

      expect(session.endedAt).toBeGreaterThan(0);
      expect(manager.getStatus()).toBeNull();
    });

    it('clears state in storage', async () => {
      await manager.createSession('Test');
      await manager.endSession();

      const state = await storage.loadState();
      expect(state.activeSessionId).toBeNull();
      expect(state.status).toBeNull();
    });

    it('allows creating a new session after ending', async () => {
      await manager.createSession('First');
      await manager.endSession();

      const second = await manager.createSession('Second');
      expect(second.name).toBe('Second');
    });

    it('throws if no session to end', async () => {
      await expect(manager.endSession()).rejects.toThrow('No active or paused session to end');
    });
  });

  describe('restore', () => {
    it('restores an active session from storage', async () => {
      // Create and persist a session
      await manager.createSession('Restore Me');
      const sessionId = manager.getActiveSession()!.id;

      // Create a new manager to simulate restart
      const newManager = new SessionManager(storage);
      const restored = await newManager.restore();

      expect(restored).not.toBeNull();
      expect(restored!.session.id).toBe(sessionId);
      expect(restored!.session.name).toBe('Restore Me');
      expect(restored!.status).toBe('active');
    });

    it('restores a paused session from storage', async () => {
      await manager.createSession('Paused Restore');
      await manager.pauseSession();

      const newManager = new SessionManager(storage);
      const restored = await newManager.restore();

      expect(restored).not.toBeNull();
      expect(restored!.status).toBe('paused');
    });

    it('returns null when no session in storage', async () => {
      const newManager = new SessionManager(storage);
      const restored = await newManager.restore();

      expect(restored).toBeNull();
    });

    it('cleans up orphaned state (session ID in state but no session file)', async () => {
      // Manually set state with a non-existent session ID
      await storage.saveState({ activeSessionId: 'ghost', status: 'active' });

      const newManager = new SessionManager(storage);
      const restored = await newManager.restore();

      expect(restored).toBeNull();

      const state = await storage.loadState();
      expect(state.activeSessionId).toBeNull();
    });
  });

  describe('single-active-session constraint', () => {
    it('enforces only one session at a time', async () => {
      await manager.createSession('Session A');

      // Cannot create another while active
      await expect(manager.createSession('Session B')).rejects.toThrow();

      // End it, then create another
      await manager.endSession();
      const b = await manager.createSession('Session B');
      expect(b.name).toBe('Session B');
    });
  });
});

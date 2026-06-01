import { Session, ExtensionState } from './types';

/**
 * Abstract storage interface. Allows swapping backends (JSON → SQLite)
 * without modifying business logic.
 */
export interface StorageProvider {
  /** Load the extension state (active session pointer). */
  loadState(): Promise<ExtensionState>;

  /** Persist the extension state. */
  saveState(state: ExtensionState): Promise<void>;

  /** Load a session by ID. Returns undefined if not found. */
  loadSession(id: string): Promise<Session | undefined>;

  /** Persist a session (creates or overwrites). */
  saveSession(session: Session): Promise<void>;

  /** List all session IDs. */
  listSessionIds(): Promise<string[]>;

  /** Delete a session by ID. */
  deleteSession(id: string): Promise<void>;

  /** Ensure the storage directory structure exists. */
  initialize(): Promise<void>;
}

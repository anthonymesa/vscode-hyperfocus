import * as fs from 'fs/promises';
import * as path from 'path';
import { Session, ExtensionState } from './types';
import { StorageProvider } from './StorageProvider';

/**
 * Filesystem JSON implementation of StorageProvider.
 * Stores one JSON file per session under <basePath>/sessions/<id>.json
 * and extension state in <basePath>/state.json.
 */
export class JsonStorageProvider implements StorageProvider {
  private readonly basePath: string;
  private readonly sessionsDir: string;
  private readonly statePath: string;

  constructor(basePath: string) {
    this.basePath = basePath;
    this.sessionsDir = path.join(basePath, 'sessions');
    this.statePath = path.join(basePath, 'state.json');
  }

  async initialize(): Promise<void> {
    await fs.mkdir(this.sessionsDir, { recursive: true });

    // Create state file if it doesn't exist
    try {
      await fs.access(this.statePath);
    } catch {
      const defaultState: ExtensionState = {
        activeSessionId: null,
        status: null,
      };
      await this.writeJson(this.statePath, defaultState);
    }
  }

  async loadState(): Promise<ExtensionState> {
    return this.readJson<ExtensionState>(this.statePath, {
      activeSessionId: null,
      status: null,
    });
  }

  async saveState(state: ExtensionState): Promise<void> {
    await this.writeJson(this.statePath, state);
  }

  async loadSession(id: string): Promise<Session | undefined> {
    const filePath = this.sessionPath(id);
    try {
      await fs.access(filePath);
      return await this.readJson<Session>(filePath, undefined as unknown as Session);
    } catch {
      return undefined;
    }
  }

  async saveSession(session: Session): Promise<void> {
    await this.writeJson(this.sessionPath(session.id), session);
  }

  async listSessionIds(): Promise<string[]> {
    try {
      const files = await fs.readdir(this.sessionsDir);
      return files.filter((f) => f.endsWith('.json')).map((f) => f.replace(/\.json$/, ''));
    } catch {
      return [];
    }
  }

  async deleteSession(id: string): Promise<void> {
    try {
      await fs.unlink(this.sessionPath(id));
    } catch {
      // Ignore if file doesn't exist
    }
  }

  private sessionPath(id: string): string {
    // Sanitize ID to prevent path traversal
    const safeId = id.replace(/[^a-zA-Z0-9_-]/g, '_');
    return path.join(this.sessionsDir, `${safeId}.json`);
  }

  private async readJson<T>(filePath: string, fallback: T): Promise<T> {
    try {
      const content = await fs.readFile(filePath, 'utf-8');
      return JSON.parse(content) as T;
    } catch {
      return fallback;
    }
  }

  private async writeJson(filePath: string, data: unknown): Promise<void> {
    const content = JSON.stringify(data, null, 2) + '\n';
    await fs.writeFile(filePath, content, 'utf-8');
  }
}

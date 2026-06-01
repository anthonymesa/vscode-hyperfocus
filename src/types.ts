/**
 * Core data model interfaces for HyperFocus Tracker.
 */

export interface TimeSegment {
  start: number; // Unix epoch ms
  end: number; // Unix epoch ms
}

export interface FileActivity {
  path: string; // Workspace-relative file path (or synthetic identifier for untitled)
  segments: TimeSegment[];
}

export interface Session {
  id: string;
  name: string;
  startedAt: number; // Unix epoch ms
  endedAt?: number; // Unix epoch ms; undefined while active
  fileActivities: FileActivity[];
}

export type SessionStatus = 'active' | 'paused' | 'ended';

export interface ExtensionState {
  activeSessionId: string | null;
  status: SessionStatus | null;
}

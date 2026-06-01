/**
 * Abstraction for determining user presence/activity.
 *
 * v1: Always returns true (assumes user is active when file is in foreground).
 * Future: Incorporate keyboard/mouse events, idle timeout, terminal activity, etc.
 */
export interface ActivityProvider {
  isUserActive(): boolean;
}

/**
 * Stub implementation for v1 — always considers the user active.
 */
export class StubActivityProvider implements ActivityProvider {
  isUserActive(): boolean {
    return true;
  }
}

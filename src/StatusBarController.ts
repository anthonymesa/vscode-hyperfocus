import * as vscode from 'vscode';
import { SessionStatus } from './types';

/**
 * Manages the status bar item displaying session state and elapsed time.
 * Shows active/paused session name with a live elapsed timer.
 * Remains visible when paused (FR-5) to remind the user to resume.
 */
export class StatusBarController {
  private statusBarItem: vscode.StatusBarItem;
  private timerInterval: ReturnType<typeof setInterval> | null = null;
  private sessionStartedAt: number = 0;
  private sessionName: string = '';
  private status: SessionStatus | null = null;

  constructor() {
    this.statusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
    this.statusBarItem.command = 'hyperfocus.showSessionQuickPick';
  }

  /**
   * Show the status bar with an active session.
   */
  showActive(name: string, startedAt: number): void {
    this.sessionName = name;
    this.sessionStartedAt = startedAt;
    this.status = 'active';
    this.updateDisplay();
    this.startTimer();
    this.statusBarItem.show();
  }

  /**
   * Update display to paused state (remains visible per FR-5).
   */
  showPaused(): void {
    this.status = 'paused';
    this.stopTimer();
    this.updateDisplay();
    // Stays visible to remind user
  }

  /**
   * Update display to active/resumed state.
   */
  showResumed(): void {
    this.status = 'active';
    this.updateDisplay();
    this.startTimer();
  }

  /**
   * Hide the status bar (session ended or no session).
   */
  hide(): void {
    this.stopTimer();
    this.status = null;
    this.statusBarItem.hide();
  }

  /**
   * Dispose of the status bar item and timer.
   */
  dispose(): void {
    this.stopTimer();
    this.statusBarItem.dispose();
  }

  private startTimer(): void {
    this.stopTimer();
    this.timerInterval = setInterval(() => {
      this.updateDisplay();
    }, 1000);
  }

  private stopTimer(): void {
    if (this.timerInterval) {
      clearInterval(this.timerInterval);
      this.timerInterval = null;
    }
  }

  private updateDisplay(): void {
    const elapsed = this.formatElapsed(Date.now() - this.sessionStartedAt);

    if (this.status === 'active') {
      this.statusBarItem.text = `$(clock) ${this.sessionName} — ${elapsed}`;
      this.statusBarItem.tooltip = `HyperFocus: Tracking "${this.sessionName}" (click for options)`;
      this.statusBarItem.backgroundColor = undefined;
    } else if (this.status === 'paused') {
      this.statusBarItem.text = `$(debug-pause) ${this.sessionName} — PAUSED`;
      this.statusBarItem.tooltip = `HyperFocus: "${this.sessionName}" is paused (click to resume)`;
      this.statusBarItem.backgroundColor = new vscode.ThemeColor('statusBarItem.warningBackground');
    }
  }

  private formatElapsed(ms: number): string {
    const totalSeconds = Math.floor(ms / 1000);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;

    if (hours > 0) {
      return `${hours}h ${this.pad(minutes)}m ${this.pad(seconds)}s`;
    }
    return `${minutes}m ${this.pad(seconds)}s`;
  }

  private pad(n: number): string {
    return n.toString().padStart(2, '0');
  }
}

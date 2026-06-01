import * as vscode from 'vscode';
import * as path from 'path';
import { JsonStorageProvider } from './JsonStorageProvider';
import { StorageProvider } from './StorageProvider';
import { SessionManager } from './SessionManager';
import { StatusBarController } from './StatusBarController';
import { ActivityTracker } from './ActivityTracker';
import { MetricsEngine } from './MetricsEngine';
import { ReportGenerator } from './ReportGenerator';
import { StubActivityProvider } from './ActivityProvider';

let storage: StorageProvider;
let sessionManager: SessionManager;
let statusBar: StatusBarController;
let activityTracker: ActivityTracker;
let reportGenerator: ReportGenerator;

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  statusBar = new StatusBarController();
  context.subscriptions.push({ dispose: () => statusBar.dispose() });

  // Register commands unconditionally so they are always discoverable
  context.subscriptions.push(
    vscode.commands.registerCommand('hyperfocus.createSession', handleCreateSession),
    vscode.commands.registerCommand('hyperfocus.pauseSession', handlePauseSession),
    vscode.commands.registerCommand('hyperfocus.resumeSession', handleResumeSession),
    vscode.commands.registerCommand('hyperfocus.endSession', handleEndSession),
    vscode.commands.registerCommand('hyperfocus.showReport', handleShowReport),
    vscode.commands.registerCommand('hyperfocus.listSessions', handleListSessions),
  );

  const workspaceRoot = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
  if (!workspaceRoot) {
    return;
  }

  // Resolve storage path from configuration
  const config = vscode.workspace.getConfiguration('hyperfocus');
  const storageDirName = config.get<string>('storagePath', '.hyperfocus');
  const storagePath = path.join(workspaceRoot, storageDirName);

  // Initialize storage
  storage = new JsonStorageProvider(storagePath);
  await storage.initialize();

  // Initialize session manager and restore any in-progress session
  sessionManager = new SessionManager(storage);
  const restored = await sessionManager.restore();

  // Initialize metrics and reporting
  const metricsEngine = new MetricsEngine();
  reportGenerator = new ReportGenerator(metricsEngine);

  if (restored) {
    if (restored.status === 'active') {
      statusBar.showActive(restored.session.name, restored.session.startedAt);
    } else if (restored.status === 'paused') {
      statusBar.showActive(restored.session.name, restored.session.startedAt);
      statusBar.showPaused();
    }
    vscode.window.showInformationMessage(
      `HyperFocus: Resumed session "${restored.session.name}" (${restored.status})`,
    );
  }

  // Initialize activity tracker
  const activityProvider = new StubActivityProvider();
  const minSegmentDuration = config.get<number>('minSegmentDuration', 5000);
  activityTracker = new ActivityTracker(
    sessionManager,
    activityProvider,
    workspaceRoot,
    minSegmentDuration,
  );
  activityTracker.start();
  context.subscriptions.push(activityTracker);
}

function requireWorkspace(): boolean {
  if (!sessionManager) {
    vscode.window.showWarningMessage(
      'HyperFocus: Open a workspace folder to use session tracking.',
    );
    return false;
  }
  return true;
}

async function handleCreateSession(): Promise<void> {
  if (!requireWorkspace()) return;

  // Check if there's already an active/paused session
  if (sessionManager.getStatus() === 'active' || sessionManager.getStatus() === 'paused') {
    const choice = await vscode.window.showWarningMessage(
      `Session "${sessionManager.getActiveSession()?.name}" is ${sessionManager.getStatus()}. End it first?`,
      'End & Create New',
      'Cancel',
    );
    if (choice !== 'End & Create New') return;
    if (activityTracker) activityTracker.closeCurrentSegment();
    await sessionManager.endSession();
    statusBar.hide();
  }

  const name = await vscode.window.showInputBox({
    prompt: 'Enter a name for the new session',
    placeHolder: 'e.g., Auth Rewrite, Bug #442',
    validateInput: (value) => (value.trim() ? null : 'Session name cannot be empty'),
  });

  if (!name) return;

  const session = await sessionManager.createSession(name.trim());
  statusBar.showActive(session.name, session.startedAt);
  vscode.window.showInformationMessage(`HyperFocus: Started session "${session.name}"`);
}

async function handlePauseSession(): Promise<void> {
  if (!requireWorkspace()) return;

  if (sessionManager.getStatus() !== 'active') {
    vscode.window.showWarningMessage('HyperFocus: No active session to pause.');
    return;
  }

  const session = await sessionManager.pauseSession();
  if (activityTracker) activityTracker.closeCurrentSegment();
  statusBar.showPaused();
  vscode.window.showInformationMessage(`HyperFocus: Paused session "${session.name}"`);
}

async function handleResumeSession(): Promise<void> {
  if (!requireWorkspace()) return;

  if (sessionManager.getStatus() !== 'paused') {
    vscode.window.showWarningMessage('HyperFocus: No paused session to resume.');
    return;
  }

  const session = await sessionManager.resumeSession();
  if (activityTracker) activityTracker.resumeTracking();
  statusBar.showResumed();
  vscode.window.showInformationMessage(`HyperFocus: Resumed session "${session.name}"`);
}

async function handleEndSession(): Promise<void> {
  if (!requireWorkspace()) return;

  const currentStatus = sessionManager.getStatus();
  if (currentStatus !== 'active' && currentStatus !== 'paused') {
    vscode.window.showWarningMessage('HyperFocus: No active or paused session to end.');
    return;
  }

  if (activityTracker) activityTracker.closeCurrentSegment();
  const session = await sessionManager.endSession();
  statusBar.hide();
  vscode.window.showInformationMessage(`HyperFocus: Ended session "${session.name}"`);
}

async function handleShowReport(): Promise<void> {
  if (!requireWorkspace()) return;

  // If there's a current session, show its report
  const activeSession = sessionManager.getActiveSession();
  if (activeSession) {
    // Flush current segment data before reporting
    if (activityTracker) await activityTracker.flush();
    showReport(activeSession);
    return;
  }

  // Otherwise, let user pick from past sessions
  const ids = await sessionManager.listSessionIds();
  if (ids.length === 0) {
    vscode.window.showInformationMessage('HyperFocus: No sessions found.');
    return;
  }

  const items: vscode.QuickPickItem[] = [];
  for (const id of ids) {
    const session = await sessionManager.loadSession(id);
    if (session) {
      const status = session.endedAt ? 'ended' : 'in-progress';
      items.push({
        label: session.name,
        description: `(${status}) — ${new Date(session.startedAt).toLocaleDateString()}`,
        detail: id,
      });
    }
  }

  const selected = await vscode.window.showQuickPick(items, {
    placeHolder: 'Select a session to view report',
  });

  if (!selected || !selected.detail) return;

  const session = await sessionManager.loadSession(selected.detail);
  if (session) {
    showReport(session);
  }
}

function showReport(session: import('./types').Session): void {
  if (!reportGenerator) return;

  const report = reportGenerator.generateText(session);
  const outputChannel = vscode.window.createOutputChannel('HyperFocus Report');
  outputChannel.clear();
  outputChannel.appendLine(report);
  outputChannel.show(true);
}

async function handleListSessions(): Promise<void> {
  if (!requireWorkspace()) return;

  const ids = await sessionManager.listSessionIds();
  if (ids.length === 0) {
    vscode.window.showInformationMessage('HyperFocus: No sessions found.');
    return;
  }

  // Load session names for display
  const items: vscode.QuickPickItem[] = [];
  for (const id of ids) {
    const session = await sessionManager.loadSession(id);
    if (session) {
      const status = session.endedAt ? 'ended' : 'in-progress';
      items.push({
        label: session.name,
        description: `(${status}) — ${new Date(session.startedAt).toLocaleDateString()}`,
        detail: id,
      });
    }
  }

  const selected = await vscode.window.showQuickPick(items, {
    placeHolder: 'Select a session to view report',
  });

  if (!selected || !selected.detail) return;

  const selectedSession = await sessionManager.loadSession(selected.detail);
  if (selectedSession) {
    showReport(selectedSession);
  }
}

export function deactivate(): void {
  if (activityTracker) {
    activityTracker.dispose();
  }
  if (statusBar) {
    statusBar.dispose();
  }
}

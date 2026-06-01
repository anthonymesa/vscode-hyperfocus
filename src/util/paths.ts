import * as path from 'path';

/**
 * Resolve a file URI to a workspace-relative path.
 * Returns a synthetic identifier for untitled/unsaved files.
 */
export function resolveFilePath(
  fileUri: { scheme: string; fsPath: string } | undefined,
  workspaceRoot: string | undefined,
): string {
  if (!fileUri) {
    return 'unknown';
  }

  // Untitled (new unsaved) files
  if (fileUri.scheme === 'untitled') {
    return `untitled:${path.basename(fileUri.fsPath) || 'Untitled'}`;
  }

  // Non-file schemes (e.g., git, output)
  if (fileUri.scheme !== 'file') {
    return `${fileUri.scheme}:${path.basename(fileUri.fsPath)}`;
  }

  // Workspace-relative path
  if (workspaceRoot && fileUri.fsPath.startsWith(workspaceRoot)) {
    return path.relative(workspaceRoot, fileUri.fsPath);
  }

  // Fallback: absolute path
  return fileUri.fsPath;
}

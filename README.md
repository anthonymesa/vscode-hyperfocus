# HyperFocus Tracker

A VS Code extension that tracks granular file-level development time during coding sessions.

> **Status:** Development build — not yet published to the marketplace.

## Features

- **Per-file time tracking** — records which files you actually spend time in during a session.
- **Seconds-granular durations** — displays time as `Xh Ym Zs` / `Ym Zs` / `Zs` for accurate short-session reporting.
- **Unique Worked Time** — merges overlapping segments to give true wall-clock coding time.
- **ASCII timeline** — visual representation of file activity across the session in text reports.
- **Context switch tracking** — counts how often you jump between files.
- **Longest focus block** — identifies your deepest uninterrupted focus period.
- **Session lifecycle** — create, pause, resume, and end named sessions.
- **Status bar integration** — live elapsed time counter with pause/active state indicator.
- **Plain JSON storage** — session data stored as human-readable JSON in `.hyperfocus/`.

---

## Loading the Extension (Development)

### Prerequisites

- [Nix](https://nixos.org/download.html) with flakes enabled
- VS Code (or VS Code Insiders)

### 1. Enter the dev environment

```bash
cd vscode-hyperfocus-tracker
nix develop
```

This provides Node.js, npm, TypeScript, esbuild, and vsce.

### 2. Install dependencies

```bash
npm install
```

### 3. Build the extension

```bash
npm run build
```

This bundles the extension into `dist/extension.js`.

### 4. Launch the Extension Development Host

**Option A — From VS Code UI:**

1. Open this folder in VS Code.
2. Press `F5` (or Run → Start Debugging).
3. A new VS Code window (the "Extension Development Host") opens with the extension loaded.

**Option B — From terminal (watch mode):**

```bash
npm run watch
```

Then press `F5` in VS Code. The watch task rebuilds automatically on file changes — just reload the Extension Development Host window (`Ctrl+Shift+P` → "Developer: Reload Window") to pick up changes.

---

## Verifying the Extension is Active

1. In the Extension Development Host window, open a folder/workspace.
2. Open the command palette (`Ctrl+Shift+P`).
3. Type `HyperFocus` — you should see the registered commands:
   - HyperFocus: Create Session
   - HyperFocus: Pause Session
   - HyperFocus: Resume Session
   - HyperFocus: End Session
   - HyperFocus: Show Report
   - HyperFocus: List Sessions
4. Running any command should display an informational message (placeholder implementations).

---

## Installing as a `.vsix` (without the dev host)

```bash
npm run build
npx vsce package --no-dependencies
```

This produces a `vscode-hyperfocus-tracker-0.1.0.vsix` file. Install it with:

```bash
code --install-extension vscode-hyperfocus-tracker-0.1.0.vsix
```

Or in VS Code: Extensions view → `...` menu → "Install from VSIX..."

---

## Project Scripts

| Script            | Description                               |
| ----------------- | ----------------------------------------- |
| `npm run build`   | Bundle extension with esbuild             |
| `npm run watch`   | Rebuild on file changes (with sourcemaps) |
| `npm run lint`    | Run ESLint                                |
| `npm run format`  | Format code with Prettier                 |
| `npm run test`    | Run tests (vitest)                        |
| `npm run package` | Package as `.vsix`                        |

---

## Storage

Session data is written to `.hyperfocus/` in your workspace root as plain JSON files. This directory is git-ignored by default.

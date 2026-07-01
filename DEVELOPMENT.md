# HyperFocus Tracker — Development Plan

> Implementation roadmap derived from [PLAN.md](PLAN.md). This document defines phases, task breakdowns, project structure, tooling, and acceptance criteria.

---

## 1. Technology Stack

| Layer           | Choice                           | Rationale                                                            |
| --------------- | -------------------------------- | -------------------------------------------------------------------- |
| Language        | TypeScript (strict mode)         | VS Code extension standard; type safety for complex segment logic.   |
| Runtime         | Node.js (VS Code extension host) | Required by the extension platform.                                  |
| Build           | esbuild                          | Fast bundling; single-file output for extension packaging.           |
| Package Manager | npm                              | Standard for VS Code extensions; lockfile stability.                 |
| Testing         | Vitest + @vscode/test-electron   | Unit tests for business logic; integration tests for extension host. |
| Linting         | ESLint + Prettier                | Consistent code style; catch common errors.                          |
| Storage (v1)    | Filesystem JSON                  | Per PLAN.md §3.4 — human-readable, no dependencies.                  |
| CI              | GitHub Actions                   | Lint, test, package on push.                                         |

---

## 2. Project Structure

```
vscode-hyperfocus-tracker/
├── .vscode/
│   ├── launch.json              # Extension debug configs
│   └── tasks.json               # Build tasks
├── src/
│   ├── extension.ts             # Activation entry point
│   ├── SessionManager.ts        # Session CRUD + lifecycle
│   ├── ActivityTracker.ts       # Editor/window event subscriptions
│   ├── ActivityProvider.ts      # User-presence abstraction (stub v1)
│   ├── MetricsEngine.ts         # Segment aggregation & calculations
│   ├── StorageProvider.ts       # Storage abstraction interface
│   ├── JsonStorageProvider.ts   # Filesystem JSON implementation
│   ├── ReportGenerator.ts       # Summary formatting
│   ├── StatusBarController.ts   # Status bar item management
│   ├── commands.ts              # Command registrations
│   ├── types.ts                 # Shared interfaces (Session, FileActivity, TimeSegment)
│   └── util/
│       ├── time.ts              # Duration formatting, segment merging
│       └── paths.ts             # Workspace-relative path resolution, untitled handling
├── test/
│   ├── unit/
│   │   ├── MetricsEngine.test.ts
│   │   ├── ActivityTracker.test.ts
│   │   ├── SessionManager.test.ts
│   │   └── util/
│   │       └── time.test.ts
│   └── integration/
│       └── extension.test.ts
├── package.json                 # Extension manifest + contributes
├── tsconfig.json
├── .eslintrc.json
├── .prettierrc
├── esbuild.config.mjs
├── PLAN.md
├── DEVELOPMENT.md
├── CHANGELOG.md
└── README.md
```

---

## 3. Phased Implementation

### Phase 1 — Scaffold & Core Infrastructure

**Goal:** Bootable extension with foundational abstractions in place.

| Task | Description                                                                            | Delivers                           |
| ---- | -------------------------------------------------------------------------------------- | ---------------------------------- |
| 1.1  | Initialize project: `package.json`, `tsconfig.json`, esbuild config, ESLint, Prettier. | Build toolchain.                   |
| 1.2  | Define `package.json` contribution points: commands, activation events.                | Extension manifest.                |
| 1.3  | Implement `src/types.ts` — `Session`, `FileActivity`, `TimeSegment` interfaces.        | Data model.                        |
| 1.4  | Implement `src/StorageProvider.ts` interface + `src/JsonStorageProvider.ts`.           | Persistence layer.                 |
| 1.5  | Implement `src/ActivityProvider.ts` — stub returning `true`.                           | AFK abstraction (future-proofing). |
| 1.6  | Wire `src/extension.ts` activation/deactivation lifecycle.                             | Extension loads in VS Code.        |
| 1.7  | Configure `.vscode/launch.json` for Extension Development Host debugging.              | Developer workflow.                |

**Acceptance:** Extension activates without error; JSON file is created/read from the workspace `.hyperfocus/` directory.

---

### Phase 2 — Session Management

**Goal:** Users can create, start, pause, and end named sessions.

| Task | Description                                                                                                                    | Delivers          |
| ---- | ------------------------------------------------------------------------------------------------------------------------------ | ----------------- |
| 2.1  | Implement `SessionManager` — create, start, pause, end, resume, get-active.                                                    | FR-1, FR-2, FR-3. |
| 2.2  | Register commands: `hyperfocus.createSession`, `hyperfocus.pauseSession`, `hyperfocus.endSession`, `hyperfocus.resumeSession`. | FR-2.             |
| 2.3  | Implement `StatusBarController` — display active/paused session name + elapsed time. Paused state remains visible.             | FR-5.             |
| 2.4  | Handle session persistence across restarts — detect incomplete session on activation, resume tracking.                         | FR-4.             |
| 2.5  | Enforce single-active-session constraint in `SessionManager`.                                                                  | FR-3.             |
| 2.6  | Write unit tests for `SessionManager` lifecycle transitions.                                                                   | Quality gate.     |

**Acceptance:** User can create "Auth Rewrite" via command palette, see it in the status bar, pause/resume it, and end it. Session data persists in `.hyperfocus/sessions/`.

---

### Phase 3 — Activity Tracking

**Goal:** Editor focus changes produce time segments attached to the active session.

| Task | Description                                                                                                                          | Delivers         |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| 3.1  | Implement `ActivityTracker` — subscribe to `onDidChangeActiveTextEditor`, `onDidChangeVisibleTextEditors`, `onDidChangeWindowState`. | FR-6, FR-7.      |
| 3.2  | On editor change: close current segment (stamp `end`), open new segment for new file.                                                | FR-6.            |
| 3.3  | On window blur: close active segment. On window focus: open new segment.                                                             | FR-7.            |
| 3.4  | Resolve file paths relative to workspace root via `util/paths.ts`.                                                                   | FR-9.            |
| 3.5  | Handle untitled/unsaved files — generate synthetic identifiers (`untitled:<n>`).                                                     | FR-11.           |
| 3.6  | Track each visible editor pane independently for split-editor scenarios.                                                             | FR-12.           |
| 3.7  | Implement 5-second minimum threshold — discard segments below threshold before persisting.                                           | FR-10.           |
| 3.8  | Integrate `ActivityProvider.isUserActive()` check at segment-close time.                                                             | Future-proofing. |
| 3.9  | Periodic flush of in-memory segments to storage (guard against crash data loss).                                                     | Reliability.     |
| 3.10 | Write unit tests for `ActivityTracker` with mocked VS Code API events.                                                               | Quality gate.    |

**Acceptance:** During an active session, switching between files produces correct `TimeSegment` entries in the stored JSON. Segments < 5s are absent. Untitled files appear with synthetic paths. Split editors produce independent segments.

---

### Phase 4 — Metrics Engine

**Goal:** Compute all v1 metrics from raw segment data.

| Task | Description                                                                                                     | Delivers                  |
| ---- | --------------------------------------------------------------------------------------------------------------- | ------------------------- |
| 4.1  | Implement `util/time.ts` — segment merge algorithm (sort by start, merge overlaps).                             | Core algorithm for FR-14. |
| 4.2  | Implement `MetricsEngine.attentionTime(session)` — sum all segment durations.                                   | FR-13.                    |
| 4.3  | Implement `MetricsEngine.uniqueWorkedTime(session)` — merge all segments, sum non-overlapping result.           | FR-14.                    |
| 4.4  | Implement `MetricsEngine.contextSwitches(session)` — count editor transitions.                                  | FR-15.                    |
| 4.5  | Implement `MetricsEngine.longestFocusBlock(session)` — max single-segment duration.                             | FR-16.                    |
| 4.6  | Implement `MetricsEngine.topFiles(session, n)` — ranked list by attention time per file.                        | Report support.           |
| 4.7  | Write comprehensive unit tests for merge algorithm edge cases (adjacent, nested, disjoint, identical segments). | Quality gate.             |

**Acceptance:** Given a session with known segments, all metric calculations produce correct, verified results.

---

### Phase 5 — Reporting & UX Polish

**Goal:** User-facing session reports and quality-of-life improvements.

| Task | Description                                                                                      | Delivers         |
| ---- | ------------------------------------------------------------------------------------------------ | ---------------- |
| 5.1  | Implement `ReportGenerator` — format session metrics into markdown/plain-text summary.           | FR-17.           |
| 5.2  | Register command `hyperfocus.showReport` — display report in an output channel or webview panel. | FR-17.           |
| 5.3  | Add status bar elapsed-time live counter (updates every ~1s while session is active).            | UX.              |
| 5.4  | Add `hyperfocus.listSessions` command — quick-pick list of past sessions.                        | Discoverability. |
| 5.5  | Handle edge cases: no workspace open, no active session, empty session.                          | Robustness.      |
| 5.6  | Write integration tests exercising the full create→track→report flow.                            | Quality gate.    |
| 5.7  | Seconds-granular duration formatting (`Xh Ym Zs` / `Ym Zs` / `Zs`).                              | Accuracy.        |
| 5.8  | ASCII timeline visualization in text and markdown reports (FR-18 partial).                       | FR-18.           |

**Acceptance:** Ending a session produces a readable summary matching the format in PLAN.md §8, including an ASCII timeline showing per-file activity bars. Status bar updates live. Duration values show seconds for short-session accuracy. Extension handles degenerate cases gracefully.

---

### Phase 6 — Packaging & Distribution

**Goal:** Publishable `.vsix` package with documentation.

| Task | Description                                                           | Delivers             |
| ---- | --------------------------------------------------------------------- | -------------------- |
| 6.1  | Write `README.md` — feature overview, usage, screenshots placeholder. | Marketplace listing. |
| 6.2  | Add extension icon and marketplace metadata to `package.json`.        | Branding.            |
| 6.3  | Configure `vsce` packaging; verify `.vsix` installs cleanly.          | Distribution.        |
| 6.4  | Set up GitHub Actions CI: lint → test → build → package.              | Automation.          |
| 6.5  | Write `CHANGELOG.md` for v1.0.0.                                      | Release hygiene.     |
| 6.6  | Tag and publish v1.0.0.                                               | Release.             |

**Acceptance:** `vsce package` produces a valid `.vsix`; CI passes on main; extension installs from `.vsix` and functions correctly.

---

## 4. Extension Manifest — Key `package.json` Contributions

```jsonc
{
  "activationEvents": ["onStartupFinished"],
  "contributes": {
    "commands": [
      {
        "command": "hyperfocus.createSession",
        "title": "HyperFocus: Create Session",
      },
      {
        "command": "hyperfocus.pauseSession",
        "title": "HyperFocus: Pause Session",
      },
      {
        "command": "hyperfocus.resumeSession",
        "title": "HyperFocus: Resume Session",
      },
      {
        "command": "hyperfocus.endSession",
        "title": "HyperFocus: End Session",
      },
      {
        "command": "hyperfocus.showReport",
        "title": "HyperFocus: Show Session Report",
      },
      {
        "command": "hyperfocus.listSessions",
        "title": "HyperFocus: List Sessions",
      },
    ],
    "configuration": {
      "title": "HyperFocus Tracker",
      "properties": {
        "hyperfocus.minSegmentDuration": {
          "type": "number",
          "default": 5000,
          "description": "Minimum segment duration in milliseconds. Segments shorter than this are discarded.",
        },
        "hyperfocus.storagePath": {
          "type": "string",
          "default": ".hyperfocus",
          "description": "Workspace-relative directory for session data files.",
        },
      },
    },
  },
}
```

---

## 5. Storage Layout (Filesystem JSON)

```
<workspace>/.hyperfocus/
├── sessions/
│   ├── <session-id>.json       # One file per session
│   └── ...
└── state.json                  # Active session pointer, extension state
```

### `state.json`

```json
{
  "activeSessionId": "abc123",
  "status": "active"
}
```

### `sessions/<id>.json`

Full `Session` object as defined in PLAN.md §6.

**Rationale:** One file per session avoids read/write contention on a monolithic file, enables simple enumeration via directory listing, and keeps individual file sizes small.

---

## 6. Key Algorithms

### Segment Merge (Unique Worked Time)

```typescript
function mergeSegments(segments: TimeSegment[]): TimeSegment[] {
  if (segments.length === 0) return [];

  const sorted = [...segments].sort((a, b) => a.start - b.start);
  const merged: TimeSegment[] = [sorted[0]];

  for (let i = 1; i < sorted.length; i++) {
    const current = sorted[i];
    const last = merged[merged.length - 1];

    if (current.start <= last.end) {
      // Overlapping or adjacent — extend
      last.end = Math.max(last.end, current.end);
    } else {
      merged.push({ ...current });
    }
  }

  return merged;
}
```

### Noise Filtering

```typescript
function filterNoise(segments: TimeSegment[], minDuration: number): TimeSegment[] {
  return segments.filter((s) => s.end - s.start >= minDuration);
}
```

---

## 7. Testing Strategy

| Level       | Scope                                                                          | Tool                  | Coverage Target                                           |
| ----------- | ------------------------------------------------------------------------------ | --------------------- | --------------------------------------------------------- |
| Unit        | `MetricsEngine`, `SessionManager`, `util/*`, `ActivityTracker` (mocked events) | Vitest                | All business logic; edge cases for merge algorithm.       |
| Integration | Full extension lifecycle in Extension Development Host                         | @vscode/test-electron | Create → track → report flow; persistence across restart. |
| Manual      | UX flows, status bar behavior, split-editor scenarios                          | Developer testing     | Pre-release validation.                                   |

### Critical Test Cases

- Merge algorithm: adjacent segments, nested segments, identical segments, single segment, empty input.
- Segment threshold: segments at exactly 5000ms (kept), at 4999ms (discarded).
- Session state transitions: active → paused → active → ended; double-pause; end while paused.
- Untitled file tracking: open untitled → switch → switch back → verify synthetic path consistency.
- Window blur/focus: segments close/open correctly; no orphan open segments.

---

## 8. Development Workflow

1. **Branch strategy:** `main` (stable) + feature branches (`feat/<name>`).
2. **Commit convention:** Conventional Commits (`feat:`, `fix:`, `refactor:`, `test:`, `docs:`).
3. **PR requirements:** All tests pass, lint clean, at least self-review.
4. **Debug cycle:** F5 launches Extension Development Host → test changes live → iterate.

---

## 9. Release History & Future Roadmap

### v1.0.1 — Bug Fixes (Released)

| Fix | Description                                                                                                                                                                                                                                                                              | Status   |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| 1   | **Exclude `.hyperfocus/` from tracking** — The extension's own internal state files (`.hyperfocus/state.json`, session JSONs) should not produce time segments. Resolved: paths starting with `.hyperfocus/` are now filtered in `openSegment()`.                                        | ✅ Fixed |
| 2   | **Track all visible editors, not just the active one** — `ActivityTracker` now subscribes to `onDidChangeVisibleTextEditors` and maintains concurrent segments for all visible panes. Unique Worked Time (merged) will now differ from Attention Time (sum) when split editors are used. | ✅ Fixed |

#### Fix #2 Implementation Summary

`ActivityTracker` was refactored from single-editor to multi-editor tracking:

- Subscribes to `onDidChangeVisibleTextEditors` instead of `onDidChangeActiveTextEditor`.
- Maintains a `Map<filePath, segmentStartTime>` for all simultaneously visible editors.
- On visibility change: closes segments for editors no longer visible, opens segments for newly visible ones.
- On window blur: closes all open segments. On focus: re-opens for all visible editors.
- Duplicate files across panes are deduplicated (one segment per unique path).

This produces overlapping segments (same time range, different files) which the MetricsEngine resolves via `mergeSegments()` for Unique Worked Time.

**v1.0.1 test suite:** 106 unit tests across 5 files, 0 lint errors, clean build.

---

### v2.0.0 — Next Major Release (In Planning)

Completion of FR-19, FR-21, and FR-23 constitutes a finished v2.0.0 release.

| Feature | Description                                        | Dependency                                                     | Priority |
| ------- | -------------------------------------------------- | -------------------------------------------------------------- | -------- |
| FR-19   | AFK detection via `ActivityProvider`               | Replace stub with real implementation (keyboard/mouse events). | High     |
| FR-21   | Multi-session aggregation ("this week", "project") | `MetricsEngine` extension for cross-session queries.           | High     |
| FR-23   | Files-modified vs. files-viewed distinction        | `onDidSaveTextDocument` integration in `ActivityTracker`.      | High     |

#### FR-19 Implementation Plan — AFK Detection (Option B: Proactive Idle Timer)

**Design:** Replace `StubActivityProvider` with an event-driven `EventActivityProvider` that tracks last-activity timestamps from VS Code input signals. A periodic idle-check timer in `ActivityTracker` proactively closes all open segments when idle threshold is exceeded, re-opening them when activity resumes. This produces accurate idle gaps even when the editor layout doesn't change.

**Phase A — ActivityProvider Expansion**

| Step | Description                                                                                                                                                                                                                                                             | Files                     |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| A.1  | Expand `ActivityProvider` interface: add `start(): void`, `getLastActivityTime(): number`, extend `vscode.Disposable`. Keep `isUserActive()` with new semantics (`now - lastActivityTime < idleThreshold`).                                                             | `src/ActivityProvider.ts` |
| A.2  | Implement `EventActivityProvider` — subscribe to `onDidChangeTextEditorSelection`, `onDidChangeTextDocument`, `onDidSaveTextDocument`, `onDidChangeTextEditorVisibleRanges`. Each signal updates `lastActivityTime = Date.now()`. Accepts `idleTimeout` in constructor. | `src/ActivityProvider.ts` |
| A.3  | Update `StubActivityProvider` to satisfy new interface — no-op `start()`/`dispose()`, `getLastActivityTime()` always returns `Date.now()`.                                                                                                                              | `src/ActivityProvider.ts` |

**Phase B — ActivityTracker Idle Integration**

| Step | Description                                                                                                                                                                                                                                           | Files                    |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| B.1  | Add idle-check timer (10s interval) to `ActivityTracker`. On tick: if `activityProvider.isUserActive() === false` and segments are open, close all segments with `endTime = activityProvider.getLastActivityTime()`. Set `idleSuspended = true`.      | `src/ActivityTracker.ts` |
| B.2  | Add activity resumption — when idle timer fires, `idleSuspended === true`, but `isUserActive()` returns true: re-open segments for all visible editors, clear flag.                                                                                   | `src/ActivityTracker.ts` |
| B.3  | Refactor `closeSegmentForPath(filePath, endTime?)` — accept optional `endTime` parameter (defaults to `Date.now()`). When closing due to idle, pass `lastActivityTime` so the segment end is the last proven activity moment, not current wall clock. | `src/ActivityTracker.ts` |

**Phase C — Configuration** _(parallel with Phase B)_

| Step | Description                                                                                                                                                                                                          | Files          |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| C.1  | Add `hyperfocus.idleTimeout` config property — type: number, default: `120000` (2 minutes). Description: "Idle timeout in milliseconds. Segments are closed after this duration of inactivity. Set to 0 to disable." | `package.json` |

**Phase D — Wiring**

| Step | Description                                                                                                                                                                                                               | Files              |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| D.1  | Update `extension.ts` — read `idleTimeout` from config. If `> 0`: instantiate `EventActivityProvider(idleTimeout)`, call `.start()`, push to subscriptions. If `0`: use `StubActivityProvider` (disables idle detection). | `src/extension.ts` |

**Phase E — Tests**

| Step | Description                                                                                                                                                                                       | Files                                |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| E.1  | New test file for `EventActivityProvider` — signals update `lastActivityTime`; `isUserActive()` returns false after timeout; disposal unsubscribes.                                               | `test/unit/ActivityProvider.test.ts` |
| E.2  | Expand ActivityTracker tests — idle timer closes segments with truncated end; activity resumption re-opens segments; no double-close when already idle; interaction with window blur during idle. | `test/unit/ActivityTracker.test.ts`  |

**Key Decisions:**

- **Idle check interval:** 10 seconds — responsive without excessive overhead.
- **Default timeout:** 120,000ms (2 minutes) — matches common developer AFK expectations.
- **Segment truncation:** On idle-close, `segment.end = lastActivityTime` (not `Date.now()`), so idle gap is excluded from tracked time.
- **On resume:** New segments start at `Date.now()` (the moment of resumed activity), not retroactively.
- **Disable option:** `hyperfocus.idleTimeout: 0` reverts to stub behavior (no idle detection).
- **Terminal signals deferred:** `onDidWriteTerminalData` is a proposed (unstable) API — omitted from v2.0.0, candidate for future enhancement.
- **StubActivityProvider preserved:** Backward-compatible for testing and opt-out users.

---

### Backlog (Undetermined Future Release)

| Feature | Description                                        | Notes                                                                                               |
| ------- | -------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| FR-20   | Export session data (JSON/CSV)                     | Low priority. `ReportGenerator` extension.                                                          |
| FR-18   | Session timeline visualization (graphical webview) | ASCII version already shipped in v1. Webview deferred.                                              |
| —       | SQLite storage backend                             | New `SqliteStorageProvider` behind existing interface. Not needed until session volume warrants it. |

---

## 10. Definition of Done — v1.0.0

- [x] Extension installs cleanly from `.vsix` on VS Code ≥ 1.85.
- [x] User can create, start, pause, resume, and end sessions via command palette.
- [x] Status bar shows active/paused session with live elapsed time.
- [x] Paused sessions display a visible reminder indicator.
- [x] Editor switching produces correct time segments in stored JSON.
- [x] Window blur/focus correctly closes/opens segments.
- [x] Segments < 5s are discarded.
- [x] Untitled files tracked with synthetic identifiers.
- [x] Split editors tracked independently.
- [x] Session report displays: Unique Worked Time, Attention Time, Context Switches, Longest Focus Block, Top Files.
- [x] ASCII timeline visualization in reports.
- [x] Seconds-granular duration formatting.
- [x] All unit tests pass (101 tests).
- [ ] Integration test for full session lifecycle passes. _(Deferred: requires `@vscode/test-electron` running in a real Extension Development Host; not feasible in unit test environment.)_
- [x] No lint errors; code formatted with Prettier.
- [x] README with usage instructions exists.
- [x] CI pipeline configured (GitHub Actions).
- [x] CHANGELOG.md written for v1.0.0.
- [x] LICENSE file present.

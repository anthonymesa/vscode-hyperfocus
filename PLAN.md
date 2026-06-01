# HyperFocus Tracker — VS Code Extension

> A developer-focused time-tracking extension that records granular file-level activity during coding sessions, providing accurate metrics on actual development work.

---

## 1. Problem Statement

Developers — particularly those with ADHD or hyperfocus tendencies — lack visibility into how their actual coding time is distributed. Existing time trackers measure wall-clock hours, not _where attention went_ during a session. Without granular data, it is impossible to reconstruct how work flowed through a task or to derive accurate "time worked" figures that account for file overlap.

---

## 2. Project Goals

1. **Track real development time** — Record per-file time segments during user-defined sessions, using Unix epoch timestamps.
2. **Derive accurate metrics** — Compute elapsed working time by merging overlapping segments across files, not by naively summing per-file totals.
3. **Provide developer insight** — Surface metrics (focus blocks, context switches, file distribution) that help developers understand their work patterns.
4. **Keep it simple initially** — Ship a functional v1 that assumes the user is actively working when a file is in the foreground. AFK detection is a future concern.
5. **Design for evolution** — Use abstractions and stored raw data so features like idle detection, visualizations, and advanced analytics can be layered on without data migration.

---

## 3. Key Design Considerations

### 3.1 "File Attention" vs. "Active Development Time"

These are distinct metrics and both are valuable:

| Metric                 | Definition                                                                                             |
| ---------------------- | ------------------------------------------------------------------------------------------------------ |
| **Attention Time**     | Sum of all per-file segment durations (may double-count overlapping periods).                          |
| **Unique Worked Time** | Union of all segments merged into non-overlapping intervals — the actual wall-clock time spent coding. |

The extension must support both. Unique Worked Time is the primary deliverable metric.

### 3.2 Segments Over Totals

Storing raw time segments rather than accumulated counters is a **hard requirement**. Without segment data:

- Overlapping file activity cannot be resolved.
- Timeline reconstructions are impossible.
- Retroactive metric calculations (e.g., longest focus block) cannot be performed.

### 3.3 AFK / Idle Handling

**v1:** Assume user is active whenever a file is in the foreground. No idle detection.

**Future:** Introduce an `ActivityProvider` abstraction that can incorporate:

- Keyboard/mouse event presence
- Configurable idle timeout threshold
- Terminal activity signals
- Git commit cadence
- Debug session state

The abstraction should be defined in v1 (returning `true`) so that no refactoring is needed when real detection is introduced.

### 3.4 Storage Strategy

| Phase | Backend                      | Rationale                                                                                                          |
| ----- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| v1    | Filesystem JSON (plain text) | Human-readable, trivially parseable by external tools (including AI assistants), no dependencies, easy to inspect. |
| v2+   | SQLite                       | Required when session count/size makes JSON I/O a bottleneck.                                                      |

**Decision:** Filesystem JSON is the v1 backend. Plain-text formats are preferred because they are easier for users to parse directly and integrate with external tooling (AI helpers, scripts, etc.).

The storage layer must be accessed through an abstraction (`StorageProvider`) to allow swapping backends without touching business logic.

---

## 4. Functional Requirements

### 4.1 Session Management

| Requirement | Description                                                                         |
| ----------- | ----------------------------------------------------------------------------------- |
| **FR-1**    | User can create a named session (e.g., "Auth Rewrite", "Bug #442").                 |
| **FR-2**    | User can start, pause, and end a session via command palette or status bar.         |
| **FR-3**    | Only one session may be active at a time.                                           |
| **FR-4**    | Sessions persist across VS Code restarts (incomplete sessions resume).              |
| **FR-5**    | Paused sessions retain a visible status bar indicator to remind the user to resume. |

### 4.2 Activity Tracking

| Requirement | Description                                                                                                                                                        |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **FR-6**    | When the active editor changes, close the current file's segment and open a new segment for the newly focused file.                                                |
| **FR-7**    | When the VS Code window loses focus, close the active segment. Resume on window refocus.                                                                           |
| **FR-8**    | Record each segment as a `{ start: number, end: number }` pair (Unix epoch milliseconds).                                                                          |
| **FR-9**    | Track file path relative to workspace root.                                                                                                                        |
| **FR-10**   | Discard segments shorter than 5 seconds as noise (not persisted to storage).                                                                                       |
| **FR-11**   | Track unsaved/untitled files using a synthetic identifier (e.g., `untitled:1`, `unsaved:<hash>`) to distinguish them from saved files.                             |
| **FR-12**   | Track each editor instance independently in split-editor scenarios. Overlapping time from duplicate files is resolved at the metrics layer via Unique Worked Time. |

### 4.3 Metrics & Reporting

| Requirement | Description                                                                                              |
| ----------- | -------------------------------------------------------------------------------------------------------- |
| **FR-13**   | Compute **Attention Time** — sum of all segment durations per file, and across all files.                |
| **FR-14**   | Compute **Unique Worked Time** — merge all segments into non-overlapping intervals, sum their durations. |
| **FR-15**   | Compute **Context Switches** — count of editor transitions during the session.                           |
| **FR-16**   | Compute **Longest Focus Block** — longest uninterrupted segment on a single file.                        |
| **FR-17**   | Provide a session summary report (text/markdown) showing key metrics and top files by time.              |

### 4.4 Future / Stretch Goals

| Requirement | Description                                                                                                                             |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| **FR-18**   | Session timeline visualization — ASCII timeline included in v1 text/markdown reports. Graphical webview visualization deferred to v2.1. |
| **FR-19**   | AFK detection via `ActivityProvider` integration.                                                                                       |
| **FR-20**   | Export session data (JSON, CSV).                                                                                                        |
| **FR-21**   | Multi-session aggregation ("this week", "this project").                                                                                |
| **FR-22**   | Average focus block duration metric.                                                                                                    |
| **FR-23**   | Files-modified vs. files-viewed distinction (integrate with `workspace.onDidSaveTextDocument`).                                         |

---

## 5. VS Code API Surface

The following VS Code APIs are required for core tracking:

```typescript
// Editor focus changes
window.onDidChangeActiveTextEditor(editor => { ... });

// Visible editor set changes (split views)
window.onDidChangeVisibleTextEditors(editors => { ... });

// Window focus/blur
window.onDidChangeWindowState(state => { ... });
```

Additional APIs for future use:

```typescript
// File save events (distinguishing viewed vs. modified)
workspace.onDidSaveTextDocument(doc => { ... });

// Terminal activity (AFK signals)
window.onDidOpenTerminal(terminal => { ... });
```

---

## 6. Data Model

```typescript
interface Session {
  id: string;
  name: string;
  startedAt: number; // Unix epoch ms
  endedAt?: number; // Unix epoch ms; undefined while active
  fileActivities: FileActivity[];
}

interface FileActivity {
  path: string; // Workspace-relative file path
  segments: TimeSegment[];
}

interface TimeSegment {
  start: number; // Unix epoch ms
  end: number; // Unix epoch ms
}
```

### Example Stored Session

```json
{
  "sessions": [
    {
      "id": "abc123",
      "name": "Auth Rewrite",
      "startedAt": 1717200000000,
      "fileActivities": [
        {
          "path": "src/auth.ts",
          "segments": [{ "start": 1717200010000, "end": 1717201000000 }]
        }
      ]
    }
  ]
}
```

---

## 7. Architecture Overview

```
┌─────────────────────────────────────────────────┐
│                  VS Code Extension               │
├─────────────────────────────────────────────────┤
│                                                  │
│  ┌────────────────┐     ┌────────────────────┐  │
│  │ SessionManager │────▶│  ActivityTracker    │  │
│  │ (create/start/ │     │  (editor events,   │  │
│  │  pause/end)    │     │   file segments)   │  │
│  └────────────────┘     └────────────────────┘  │
│          │                        │              │
│          ▼                        ▼              │
│  ┌────────────────┐     ┌────────────────────┐  │
│  │StorageProvider │     │  MetricsEngine     │  │
│  │ (JSON/SQLite)  │     │  (aggregate calcs) │  │
│  └────────────────┘     └────────────────────┘  │
│                                   │              │
│                                   ▼              │
│                          ┌────────────────────┐  │
│                          │ ReportGenerator    │  │
│                          │ (summary/export)   │  │
│                          └────────────────────┘  │
│                                                  │
│  ┌────────────────────────────────────────────┐  │
│  │ ActivityProvider (AFK abstraction, v2+)    │  │
│  └────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────┘
```

| Component            | Responsibility                                                              |
| -------------------- | --------------------------------------------------------------------------- |
| **SessionManager**   | CRUD lifecycle for sessions; enforces single-active-session constraint.     |
| **ActivityTracker**  | Subscribes to VS Code editor/window events; produces `TimeSegment` records. |
| **MetricsEngine**    | Computes derived metrics from raw segment data.                             |
| **StorageProvider**  | Persists and retrieves session data; swappable backend.                     |
| **ReportGenerator**  | Formats metrics into human-readable summaries or exports.                   |
| **ActivityProvider** | Abstraction for determining user presence (stub in v1).                     |

---

## 8. Example Session Report

```
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  Session: Authentication Rewrite
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  Started .............. 2026-06-01 09:00
  Ended ................ 2026-06-01 13:30
  Unique Worked Time ... 3h 12m 8s
  Attention Time ....... 4h 8m 14s
  Files Touched ........ 18
  Context Switches ..... 27
  Longest Focus Block .. 52m 30s

  Top Files:
    src/auth.ts ........ 54m 0s
    src/token.ts ....... 41m 0s
    src/login.tsx ...... 33m 0s

  Timeline:

                            09:00:00                                  13:30:00
                            ┼──────────────────────────────────────────────────┼
    src/auth.ts           │████████████··········································│
    src/token.ts          │············█████████································│
    src/login.tsx         │·····················███████··························│
                            ┼──────────────────────────────────────────────────┼
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
```

> **Note:** Duration values include seconds granularity for accurate short-session tracking. The ASCII timeline visualizes file activity across the session's time span.

---

## 9. Constraints & Assumptions

- **v1 assumes active presence** — no idle/AFK timeout logic. Users are expected to end sessions when stepping away.
- **Single workspace** — v1 tracks files within the current workspace only.
- **No cloud sync** — all data stored locally.
- **Filesystem JSON storage** — session data is stored as plain-text JSON files on disk, accessible to external tools.
- **Minimum segment threshold** — segments < 5 seconds are discarded before persistence (noise reduction).
- **Extension activation** — the extension activates on VS Code startup (or when a session command is invoked).
- **Performance** — segment tracking must not introduce perceptible latency; event handlers should be lightweight.
- **Split editors tracked independently** — each editor pane generates its own segments; overlap is resolved by the metrics engine.

---

## 10. Resolved Design Decisions

| #   | Question                                                       | Decision                                                                                                                                                                                          | Impact                            |
| --- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| 1   | Should paused sessions leave the status bar indicator visible? | **Yes.** The indicator remains visible (with a "paused" state) to remind the user to resume.                                                                                                      | Added FR-5.                       |
| 2   | Should very short segments be discarded as noise?              | **Yes.** Segments shorter than 5 seconds are discarded before storage.                                                                                                                            | Added FR-10; updated constraints. |
| 3   | Should the extension track unsaved/untitled files?             | **Yes.** Unsaved files are tracked using a synthetic identifier (e.g., `untitled:<n>` or a temp-derived name) to indicate their transient status.                                                 | Added FR-11.                      |
| 4   | Should split-editor scenarios track multiple visible files?    | **Yes.** Each editor pane is tracked independently; the same file in two panes generates separate segments. Overlap is naturally resolved at the metrics layer when computing Unique Worked Time. | Added FR-12; updated constraints. |
| 5   | What storage mechanism for v1?                                 | **Filesystem JSON.** Plain-text files on disk — human-readable, easily consumed by external tools and AI assistants. Not `globalState` or `workspaceState`.                                       | Updated §3.4 Storage Strategy.    |

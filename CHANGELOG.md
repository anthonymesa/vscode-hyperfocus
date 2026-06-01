# Changelog

All notable changes to HyperFocus Tracker will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.1] - 2026-06-01

### Fixed

- **Excluded `.hyperfocus/` from tracking** — The extension's own internal state files no longer produce time segments.
- **Track all visible editors concurrently** — `ActivityTracker` now uses `onDidChangeVisibleTextEditors` to maintain segments for all visible panes simultaneously. Unique Worked Time will now correctly differ from Attention Time when split editors are in use.

### Changed

- `ActivityTracker` refactored from single-editor to multi-editor segment tracking via a `Map<filePath, segmentStartTime>`.
- Test suite expanded to 106 tests (from 101).

---

## [1.0.0] - 2026-06-01

### Added

- **Session Management** — Create, pause, resume, and end named coding sessions via command palette.
- **Activity Tracking** — Automatic per-file time segment recording on editor focus changes, window blur/focus, and split-editor scenarios.
- **Metrics Engine** — Computes Unique Worked Time (merged segments), Attention Time, Context Switches, Longest Focus Block, and Top Files.
- **Session Reports** — Text and Markdown reports with key metrics and per-file breakdown.
- **ASCII Timeline** — Visual representation of file activity across the session duration in reports.
- **Seconds-Granular Durations** — Time displayed as `Xh Ym Zs` / `Ym Zs` / `Zs` for accurate short-session reporting.
- **Status Bar Integration** — Live elapsed time counter with active/paused state indicator and warning background when paused.
- **Session Persistence** — Sessions survive VS Code restarts; incomplete sessions resume automatically on activation.
- **Noise Filtering** — Segments shorter than 5 seconds are discarded to reduce noise.
- **Split-Editor Tracking** — Each editor pane tracked independently; overlap resolved by metrics engine.
- **Untitled File Tracking** — Unsaved/untitled files tracked with synthetic identifiers.
- **Filesystem JSON Storage** — Session data stored as human-readable JSON in `.hyperfocus/sessions/`.
- **List Sessions** — Quick-pick interface to browse and view reports for past sessions.

### Technical

- TypeScript strict mode, esbuild bundled, targeting VS Code ≥ 1.85.
- 101 unit tests across 5 test files (Vitest).
- StorageProvider and ActivityProvider abstractions for future extensibility.

# Changelog

Notable changes by version, newest first.

## [2.2.0] - 2026-12-12

- Added **Quick Generate** with ten styles, saved presets, hook development, phrase continuation, bass and countermelody ideas, and ranked alternatives.
- Added MIDI track import, generation locks (Shift+L), melody framing, preset search and interface scaling.
- Expanded Takes with favorites, names, scoped loading, variants and optional local ranking based on favorites.
- Improved melody analysis with interval-based motif recognition, rhythmic identity, singability and undoable editing suggestions.
- Fixed generation in partial bars, recurring motif patterns, take scoring and duplicate detection. Restored the build and check scripts.

## [2.1.7] - 2026-10-06

- Added **Length var** to the Feel module for adjustable per-note length variation (0–100%, off by default). Variation repeats with the same seed and avoids new overlaps; custom rhythms keep their authored lengths.
- Existing saved generator settings reset on next load when defaults refresh.

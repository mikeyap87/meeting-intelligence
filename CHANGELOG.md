# Changelog

## Unreleased

- Built the first local Meeting Intelligence prototype.
- Added browser capture, local recording save, playback library, transcript import, summary/action-item assistant, and workspace docs.
- Added a local recorder pipeline self-test and optional server-side OpenAI transcription endpoint gated by local env.
- Verified OpenAI transcription with a disposable generated MP3 smoke test.
- Added local upload/transcribe UI, setup status, OpenAI structured notes, OpenAI-backed meeting chat, and desktop recording registration API.
- Added a SwiftPM ScreenCaptureKit desktop-helper prototype plus project run script.
- Added desktop-helper display/window target listing and dashboard target picker.
- Verified selected-window local capture through the dashboard API.
- Added session status/progress, auto-transcribe preference warning, library search/filter controls, rename/archive/delete confirmation, and Markdown notes export.
- Verified a short dashboard-started helper recording and library search in the in-app browser.
- Added a dashboard Stop helper control and safer early-stop finalization for native helper recordings.
- Added a double-click local launcher plus a stop script for launcher-started dashboard sessions.
- Verified helper early-stop: a planned 20-second desktop capture stopped after a few seconds, finalized, and registered locally without OpenAI transcription.

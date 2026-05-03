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
- Added a SwiftUI/WebKit Mac app wrapper and packaging script that builds `dist/Meeting Intelligence.app`.
- Added a launch-readiness checklist to the dashboard and verified it reaches 6/6 ready for local launch on this Mac.
- Ad-hoc signed the local app bundle for personal launch testing; Developer ID signing/notarization remains future distribution work.
- Refreshed the dashboard into a more premium Mac utility interface with a stronger header, cleaner readiness cards, and tighter responsive layout.
- Added a restartable first-run guided tour plus a Help panel for recording, permissions, transcription, and notes workflows.
- Generated, selected, and installed the Private Recorder app icon as macOS `.icns` resources for the local app bundle.
- Simplified the dashboard after review: recorder-first header, compact status strip, collapsed readiness checklist, desktop helper controls inside the recorder, and working sidebar jumps.
- Changed the left navigation from page-scroll jumps into app-style section switching, moved recording management actions into Library, and widened Notes actions so buttons stay inside the page.
- Added the approved Private Recorder logo into the dashboard chrome, added selected-recording transcription readiness/preflight messaging, and tightened mobile Notes layout so actions stay inside the viewport.
- Added long-recording transcription resilience: the Mac helper can export local `.m4a` audio chunks, the Node transcription flow sends chunked audio under the OpenAI limit, and the dashboard now treats longer recordings as transcribable when chunking is available.
- Added V1 finish-line polish: background transcription job progress/retry, a real meeting readiness card, clearer Mac app startup failure actions, and final V1 checklist docs.

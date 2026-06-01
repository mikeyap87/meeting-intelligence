# Meeting Intelligence

Local-first AI meeting recorder prototype built for Codex.

This is our own implementation inspired by the public meeting-recorder idea, without copying that repo's private-licensed code. V1 runs locally, records a selected browser/window/screen, saves the recording into this project folder, and lets you transcribe or import a transcript for summary, action-item, and timestamp search.

## Local URL

- Main: `http://127.0.0.1:5217`
- Reserved staging: `http://127.0.0.1:6256`

## Run

```bash
npm run dev
```

## Mac App

Build the local Mac app bundle:

```bash
./script/package_mac_app.sh
```

Then open:

```bash
open "dist/Meeting Intelligence.app"
```

The Mac app opens the dashboard in a native window and starts the local server when needed. This is a local ad-hoc signed app for personal use, not a notarized public installer yet.

You can also double-click the simpler command launcher:

```text
Meeting Intelligence.command
```

That launcher starts the local dashboard if it is not already running and opens `http://127.0.0.1:5217`.

To stop a server that was started by the launcher:

```bash
./script/stop_app.sh
```

## Check

```bash
npm run check
```

## Desktop Helper

Check the native helper:

```bash
./script/build_and_run.sh --verify
```

Check macOS permissions:

```bash
./script/build_and_run.sh status
```

List recordable displays and windows:

```bash
./script/build_and_run.sh targets
```

Split a Mac-readable recording into local audio chunks for long transcription:

```bash
./script/build_and_run.sh chunk --input artifacts/recordings/example.mp4 --output-dir artifacts/transcription-chunks/example --max-bytes 23068672
```

Record a short desktop capture after granting Screen Recording and Microphone:

```bash
./script/build_and_run.sh record --duration 30 --title "Zoom test" --source-app "Zoom"
```

## What Works In V1

- Browser-based screen/window recorder.
- Mic and browser-supported screen audio modes.
- Existing audio/video file upload for local transcription.
- Local recording library.
- Local playback from `artifacts/recordings`.
- Session status card for active/saved recordings.
- Library search, filters, rename, archive, delete confirmation, and Markdown notes export.
- Library multi-select with Shift-click ranges and Command/Ctrl-click toggles for deleting several recordings at once.
- Select visible, clear selection, and bulk archive/restore for faster library cleanup.
- Transcript paste/import.
- OpenAI transcription button when `OPENAI_API_KEY` is configured locally.
- Selected-recording transcription readiness status before provider calls.
- Long recordings can be split into local `.m4a` audio chunks before OpenAI transcription.
- Live transcription progress for preparing, chunking, transcribing, notes generation, failure, and retry.
- Real meeting test checklist for helper, screen permission, microphone permission, and OpenAI readiness.
- Optional auto-transcribe-after-recording preference with an in-app transmission warning.
- OpenAI-powered structured meeting notes and meeting chat when `OPENAI_API_KEY` is configured locally.
- SwiftPM desktop helper using ScreenCaptureKit for native Mac display/window capture.
- Dashboard target picker for display versus individual window recording.
- Dashboard Start recording and Stop recording controls for native Mac recordings.
- Desktop recordings run until you click Stop recording, with a hidden safety limit to prevent accidental endless recording.
- Native Mac app wrapper with embedded dashboard window.
- Double-click local launcher for the dashboard.
- Launch-readiness checklist in the dashboard.
- Premium Mac-app dashboard refresh.
- Restartable guided tour and Help panel.
- Private Recorder app icon installed in the Mac app bundle.
- Private Recorder logo shown in the dashboard sidebar.

## What Is Not Live Yet

- Developer ID signing, notarization, and public installer packaging.
- Cloud storage.
- Public share links.
- Team auth.

Automatic transcription is wired and has passed a disposable MP3 smoke test through OpenAI. It stays disabled unless `OPENAI_API_KEY` is added to a local `.env`. Longer recordings are chunked locally first when the Mac helper can read the media file.

The desktop helper builds locally, reports permission readiness, lists recordable targets, and has passed local display and selected-window capture smoke tests. It can now be stopped early from the dashboard and still finalize/register the recording. Real meeting quality still depends on the selected app/window and clear speech.

The dashboard-driven recording flow now has a visible session state and has passed short local-only helper recording and early-stop smoke tests.

The local Mac app bundle builds into `dist/Meeting Intelligence.app`, launches successfully, and shows the dashboard with a 6/6 local launch-readiness checklist on this Mac.

The dashboard now includes a guided first-run tour and a Help panel for the main local workflow: readiness, desktop capture, transcription, notes, library, and meeting chat.

The Mac app bundle uses the approved Private Recorder icon generated for this project.

Cloud/provider expansion beyond transcription stays approval-gated until the local core recorder is proven.

## Final V1 Checklist

- App opens from `dist/Meeting Intelligence.app`.
- Desktop helper lists windows/displays.
- 60-second desktop recording saves.
- Long MP4 chunk smoke test passes.
- OpenAI transcription works.
- Notes and chat work.
- Delete requires confirmation.

## Open Source

If you want to contribute, start with `CONTRIBUTING.md`. For private vulnerability reports, use `SECURITY.md`. Contributor expectations live in `CODE_OF_CONDUCT.md`.

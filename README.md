# Meeting Intelligence

Meeting Intelligence is a privacy-first, local-first meeting recorder and analysis workspace for macOS. It is aimed at founders, operators, coaches, agencies, and small teams that want useful meeting memory without starting from a cloud-first SaaS product.

- Privacy-first by default: recordings, notes, and library data stay on your machine.
- Two capture paths: browser recording and native macOS display/window capture.
- Optional OpenAI layer: transcription, summaries, action items, and transcript chat only activate when you configure `OPENAI_API_KEY`.
- Built for real workflows: transcript import, searchable history, follow-up notes, and meeting chat live in one local workspace.

## Project Status

This repository is an early open-source macOS and local-web MVP. It is usable locally today, but it is not yet a notarized public installer, a team product, or a hosted meeting platform.

## Why This Project Exists

Most AI meeting tools assume that every recording, transcript, and follow-up workflow should live inside a cloud product. Meeting Intelligence is the opposite starting point: keep the default workflow local, make the trust boundary explicit, and only use external AI when it materially improves the result.

The project is especially aimed at people who want searchable meeting memory, structured notes, and follow-up help without handing every meeting over to a closed, always-online system.

## Quick Start

Requirements:

- Node.js 20 or newer for the local dashboard
- macOS for the native helper and Mac app wrapper

Run the local dashboard:

```bash
npm run dev
```

Open:

```text
http://127.0.0.1:5217
```

Reserved staging URL:

```text
http://127.0.0.1:6256
```

Run the lightweight code check:

```bash
npm run check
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

The Mac app opens the dashboard in a native window and starts the local server when needed. It is currently a local ad-hoc signed app for personal use, not a notarized public installer.

You can also double-click the simpler command launcher:

```text
Meeting Intelligence.command
```

That launcher starts the local dashboard if it is not already running and opens `http://127.0.0.1:5217`.

To stop a server that was started by the launcher:

```bash
./script/stop_app.sh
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

## Current Capabilities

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

## Trust Boundary

- By default, recordings, notes, and library data stay local.
- OpenAI features stay off until a local `.env` includes `OPENAI_API_KEY`.
- Longer recordings are chunked locally before transcription when needed.
- Cloud storage, sharing, and team features are intentionally not active yet.

Automatic transcription is wired and has passed a disposable MP3 smoke test through OpenAI. It stays disabled unless `OPENAI_API_KEY` is added to a local `.env`. Longer recordings are chunked locally first when the Mac helper can read the media file.

## Not Live Yet

- Developer ID signing, notarization, and public installer packaging.
- Cloud storage.
- Public share links.
- Team auth.

The desktop helper builds locally, reports permission readiness, lists recordable targets, and has passed local display and selected-window capture smoke tests. It can now be stopped early from the dashboard and still finalize/register the recording. Real meeting quality still depends on the selected app/window and clear speech.

The dashboard-driven recording flow now has a visible session state and has passed short local-only helper recording and early-stop smoke tests.

The local Mac app bundle builds into `dist/Meeting Intelligence.app`, launches successfully, and shows the dashboard with a 6/6 local launch-readiness checklist on this Mac.

The dashboard now includes a guided first-run tour and a Help panel for the main local workflow: readiness, desktop capture, transcription, notes, library, and meeting chat.

The Mac app bundle uses the approved Private Recorder icon generated for this project. Cloud and provider expansion beyond transcription stays approval-gated until the local core recorder is proven.

## Verification Snapshot

- App opens from `dist/Meeting Intelligence.app`.
- Desktop helper lists windows/displays.
- 60-second desktop recording saves.
- Long MP4 chunk smoke test passes.
- OpenAI transcription works.
- Notes and chat work.
- Delete requires confirmation.

## Roadmap

See [ROADMAP.md](ROADMAP.md) for the current public maintainer priorities.

## Good First OSS Areas

- Field-test the recorder on real Zoom or Google Meet calls and document what breaks.
- Improve the path from local-only app bundle to safer public macOS distribution.
- Add privacy-safe fixtures for transcript and notes smoke checks.

The public issue tracker already calls out `good first issue`, `documentation`, and `help wanted` work for contributors who want a smaller entry point.

## Open Source

If you want to contribute, start with `CONTRIBUTING.md`. For private vulnerability reports, use `SECURITY.md`. Contributor expectations live in `CODE_OF_CONDUCT.md`.

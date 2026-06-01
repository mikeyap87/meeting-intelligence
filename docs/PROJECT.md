# Meeting Intelligence

## What This Is

Meeting Intelligence is a privacy-first, local-first meeting recorder and analysis app. It is meant to become a practical alternative to cloud-default meeting note tools: record meetings, save the video locally, attach or generate a transcript, summarize what happened, extract action items, and ask questions against the transcript.

## Who It Serves

The first users are founders, operators, coaches, agencies, and small teams who want meeting memory without handing every call to a subscription tool. The project is especially useful for people who want local-first capture, review, and follow-up workflows before they decide whether any cloud layer is worth adding.

## Problem It Solves

Meetings create useful context, decisions, and follow-ups, but the details get scattered. Existing AI note takers can be expensive, opaque, or too tied to a vendor. This project keeps the first version local and private while proving the workflow.

## Open Source Direction

The open-source story for this repo is a concrete local tool with a visible trust boundary, not a generic hosted meeting bot. The most useful public contribution areas are capture reliability, real-world field testing, privacy-safe transcript fixtures, and safer macOS distribution.

## Core Features

- Browser-based screen/window capture.
- Mic plus browser-supported screen audio modes.
- Local recording upload into `artifacts/recordings`.
- Existing audio/video file upload into `artifacts/recordings`.
- Local recording library and playback.
- Session status card for recording state, target, elapsed time, and save outcome.
- Library search, filters, rename, archive, delete confirmation, and Markdown notes export.
- Transcript paste/import with timestamp parsing.
- Optional server-side OpenAI transcription when a local `OPENAI_API_KEY` exists.
- Long-recording transcription path that chunks Mac-readable recordings into local `.m4a` audio slices before provider upload.
- Live transcription job progress with retry for preparing, chunking, transcribing, notes generation, ready, and failed states.
- Optional auto-transcribe-after-recording preference with explicit in-app warning before enabling.
- OpenAI-powered structured notes and meeting chat when a local `OPENAI_API_KEY` exists.
- SwiftPM desktop helper using ScreenCaptureKit for native Mac display/window capture.
- Dashboard target picker for selecting the whole display or a specific app window.
- Dashboard controls to start and stop native helper recordings.
- Real meeting test card for helper, Screen Recording, Microphone, and OpenAI readiness.
- Local double-click launcher for opening the app without remembering terminal commands.
- Premium Mac-app visual refresh for the command-center dashboard.
- Restartable guided onboarding tour and user-facing Help panel.
- Approved Private Recorder app icon generated, converted to macOS icon resources, installed into the Mac app bundle, and shown in the dashboard sidebar.
- Selected-recording transcription readiness status that explains whether a file is ready, missing an OpenAI key, already transcribing, or too large for the current one-pass transcription limit.

## Stack And Architecture

- Standard Node.js HTTP server in `server.js`.
- Static app UI in `public/index.html`, `public/styles.css`, and `public/app.js`.
- SwiftPM desktop helper in `desktop-helper`.
- SwiftPM native Mac app wrapper in `mac-app`.
- Recording metadata in `data/recordings.json`.
- Recording media files in `artifacts/recordings`.
- Temporary transcription chunks in ignored `artifacts/transcription-chunks`.

No external services are required in V1. Automatic transcription is present but disabled unless a local `.env` provides `OPENAI_API_KEY`.

## Local Setup

```bash
npm run dev
```

Or double-click `Meeting Intelligence.command` from the project folder. The launcher starts the dashboard if needed and opens the local app.

To stop a launcher-started server:

```bash
./script/stop_app.sh
```

Open:

```text
http://127.0.0.1:5217
```

Build and open the Mac app bundle:

```bash
./script/package_mac_app.sh
open "dist/Meeting Intelligence.app"
```

The current Mac app bundle is local and ad-hoc signed. It is appropriate for personal use on this Mac, but it is not Developer ID signed or notarized for public distribution yet.

Run checks:

```bash
npm run check
```

Check the desktop helper:

```bash
./script/build_and_run.sh --verify
```

Run helper permission status:

```bash
./script/build_and_run.sh status
```

List helper recording targets:

```bash
./script/build_and_run.sh targets
```

Split a longer recording into local transcription chunks:

```bash
./script/build_and_run.sh chunk --input artifacts/recordings/example.mp4 --output-dir artifacts/transcription-chunks/example --max-bytes 23068672
```

## Important Decisions

- Do not copy code from `albertshiney/utter_public`; that repo has no open-source license and says private license.
- Use the public repo and video as a product checklist only.
- Keep V1 local/private by default.
- Keep transcription opt-in behind a local `.env` key.
- Delay cloud storage and public sharing until the recorder workflow is proven.
- Keep secrets server-side in future versions; the desktop app should not hold storage or database write credentials.

## Current Status

App UI: working locally.

Core goal: local browser recorder, upload flow, desktop-helper capture, record-until-stop behavior with a hidden safety limit, meeting library, multi-select and bulk cleanup controls, opt-in transcription path with selected-recording readiness checks, long-recording chunking, live progress/retry, launch-readiness checklist, local Mac app wrapper, refreshed visual system, app-style sidebar navigation, Help panel, and guided onboarding are implemented.

Still blocked: Developer ID signing/notarization, portable installer packaging, and a final real meeting field test.

Automatic transcription has passed a disposable OpenAI MP3 smoke test and a desktop-helper audio smoke test with the local env key loaded. Long recordings now use a Mac helper chunking pass before provider upload, with generated chunks kept in ignored local storage.

Desktop helper builds through SwiftPM, lists display/window targets, records selected windows until the user clicks Stop recording, registers completed recordings through the local Node API, has a dashboard-visible session state, and keeps a hidden safety limit to prevent accidental endless recording.

Mac app wrapper builds into `dist/Meeting Intelligence.app`, launches successfully, shows the dashboard in a native window, and includes clearer startup failure actions for opening the project folder, logs, and browser fallback.

Design direction is now a premium local Mac utility: compact sticky sidebar with the approved Private Recorder logo, app-style sections for Recorder, Library, Notes, and Settings, recorder-first layout, Library-owned recording management actions, focused Help, a first-run tour that can be restarted from the sidebar or Help panel, and mobile layouts that keep key Notes actions inside the viewport.

## Next Priorities

1. Run a real Zoom/Meet field test when an actual call is available.
2. Prepare public distribution later with Developer ID signing, hardened runtime review, notarization, and a DMG/pkg installer.

## Final V1 Checklist

- App opens from `dist/Meeting Intelligence.app`.
- Desktop helper lists windows/displays.
- 60-second desktop recording saves.
- Long MP4 chunk smoke test passes.
- OpenAI transcription works.
- Notes and chat work.
- Delete requires confirmation.

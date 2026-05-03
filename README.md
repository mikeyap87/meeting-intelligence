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
- Transcript paste/import.
- OpenAI transcription button when `OPENAI_API_KEY` is configured locally.
- Optional auto-transcribe-after-recording preference with an in-app transmission warning.
- OpenAI-powered structured meeting notes and meeting chat when `OPENAI_API_KEY` is configured locally.
- SwiftPM desktop helper using ScreenCaptureKit for native Mac display/window capture.
- Dashboard target picker for display versus individual window recording.

## What Is Not Live Yet

- Packaged Mac app installer.
- Cloud storage.
- Public share links.
- Team auth.

Automatic transcription is wired and has passed a disposable MP3 smoke test through OpenAI. It stays disabled unless `OPENAI_API_KEY` is added to a local `.env`.

The desktop helper builds locally, reports permission readiness, lists recordable targets, and has passed local display and selected-window capture smoke tests. Real meeting quality still depends on the selected app/window and clear speech.

The dashboard-driven recording flow now has a visible session state and has passed a short local-only helper recording smoke test.

Cloud/provider expansion beyond transcription stays approval-gated until the local core recorder is proven.

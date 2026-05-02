# Meeting Intelligence

## What This Is

Meeting Intelligence is a local-first meeting recorder and analysis app. It is meant to become our own Fathom/Otter-style tool: record meetings, save the video, attach or generate a transcript, summarize what happened, extract action items, and ask questions against the transcript.

## Who It Serves

The first user is Mike and the Codex workspace. The product direction is useful for founders, operators, coaches, agencies, and small teams who want meeting memory without handing every call to a subscription tool.

## Problem It Solves

Meetings create useful context, decisions, and follow-ups, but the details get scattered. Existing AI note takers can be expensive, opaque, or too tied to a vendor. This project keeps the first version local and private while proving the workflow.

## Core Features

- Browser-based screen/window capture.
- Mic plus browser-supported screen audio modes.
- Local recording upload into `artifacts/recordings`.
- Local recording library and playback.
- Transcript paste/import with timestamp parsing.
- Optional server-side OpenAI transcription when a local `OPENAI_API_KEY` exists.
- Local assistant for summaries, action items, and topic lookup.

## Stack And Architecture

- Standard Node.js HTTP server in `server.js`.
- Static app UI in `public/index.html`, `public/styles.css`, and `public/app.js`.
- Recording metadata in `data/recordings.json`.
- Recording media files in `artifacts/recordings`.

No external services are required in V1. Automatic transcription is present but disabled unless a local `.env` provides `OPENAI_API_KEY`.

## Local Setup

```bash
npm run dev
```

Open:

```text
http://127.0.0.1:5217
```

Run checks:

```bash
npm run check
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

Core goal: first local browser recorder, meeting library, and opt-in transcription path are implemented.

Still blocked: native Mac system audio needs the desktop-helper phase.

Automatic transcription has passed a disposable OpenAI MP3 smoke test with the local env key loaded.

## Next Priorities

1. Browser-test real recording on this Mac with mic and screen capture.
2. Add a one-click local upload/transcribe flow for audio/video files.
3. Build a Tauri desktop companion for reliable Mac meeting capture.

# Meeting Intelligence

Local-first AI meeting recorder prototype built for Codex.

This is our own implementation inspired by the public meeting-recorder idea, without copying that repo's private-licensed code. V1 runs locally, records a selected browser/window/screen through the browser, saves the recording into this project folder, and lets you paste/import a transcript for summary, action-item, and timestamp search.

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

## What Works In V1

- Browser-based screen/window recorder.
- Mic and browser-supported screen audio modes.
- Local recording library.
- Local playback from `artifacts/recordings`.
- Transcript paste/import.
- Optional OpenAI transcription button when `OPENAI_API_KEY` is configured locally.
- Local summary, action-item, and topic search assistant.

## What Is Not Live Yet

- Native desktop recorder.
- True Mac system-wide audio helper.
- Live automatic transcription provider call.
- Cloud storage.
- Public share links.
- Team auth.

Automatic transcription is wired but intentionally disabled until `OPENAI_API_KEY` is added to a local `.env`.

Those cloud/provider steps stay approval-gated until the local core recorder is proven.

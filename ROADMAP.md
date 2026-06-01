# Meeting Intelligence Roadmap

Meeting Intelligence is being developed as a local-first meeting memory tool with an optional AI layer, not as a cloud-first meeting bot.

## Current Focus

1. Prove the real-world recording workflow on actual Zoom and Google Meet calls.
2. Prepare safer public distribution for macOS with signing, hardened runtime review, notarization, and installer packaging.
3. Keep transcription and meeting-note workflows reliable for longer recordings and failure cases.

## Near-Term Priorities

1. Real meeting field test
   Validate audio quality, stop behavior, saved recording registration, and transcript usefulness on real calls instead of only smoke tests.
2. Distribution readiness
   Move from ad-hoc local app packaging toward a more contributor-friendly and public-safe install path.
3. Recorder and transcript resilience
   Improve edge-case handling around large files, chunking, retry, and post-recording processing feedback.

## Next Wave

1. Better contributor fixtures for recordings, transcripts, and UI smoke checks.
2. More polished export and follow-up workflows for notes and action items.
3. Safer bulk-library operations and clearer restore/archive behavior.

## Later

1. Optional team and workspace concepts after the single-user local workflow is proven.
2. Optional cloud storage or share flows only behind explicit trust-boundary decisions.

## Not The Goal Right Now

- Always-on cloud meeting capture
- Forced provider lock-in
- Shipping a hosted SaaS before the local workflow is solid

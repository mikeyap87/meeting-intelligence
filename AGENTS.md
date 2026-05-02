# Meeting Intelligence Instructions

## Working Style

- Keep changes small, reversible, and tied to the user-visible recorder workflow.
- Explain whether a change improves the real meeting recorder or only setup/UI.
- Do not copy code from third-party repos unless the license clearly allows it and the owner approves.

## Safety

- Do not publish, deploy, or connect paid providers without explicit approval.
- Do not commit recordings, transcripts, API keys, or local meeting data.
- Keep future provider keys in local environment files only.

## Git Workflow

- Use a feature branch for meaningful changes when this becomes a git repo.
- Make checkpoints before large recorder, storage, or provider changes.
- Do not work directly on `main` unless the owner explicitly asks.

## Documentation

- Keep `docs/PROJECT.md` current when product behavior, setup, ports, or provider decisions change.
- Keep `README.md` focused on how to run and verify the app.

## QA

- Run `npm run check` before marking work complete.
- For UI changes, test desktop and mobile widths.
- For recorder changes, verify capture start, stop, save, playback, transcript save, and chat response.

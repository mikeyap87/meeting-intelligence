# Contributing to Meeting Intelligence

Thanks for helping improve Meeting Intelligence.

## What To Optimize For

- Keep the default workflow local-first and privacy-conscious.
- Prefer small, reversible changes over broad rewrites.
- Make recorder, storage, and provider boundaries explicit in pull requests.
- Update `README.md` or `docs/PROJECT.md` when setup, permissions, or workflow behavior changes.

## Local Setup

```bash
npm run dev
```

Open `http://127.0.0.1:5217/`.

## Checks

```bash
npm run check
```

Run checks before opening a pull request.

## Finding Work

- Read [ROADMAP.md](ROADMAP.md) for current maintainer priorities.
- Look for issues whose titles start with `starter:` if you want a smaller first contribution.
- Look for issues whose titles start with `help wanted:` if you want a broader task that still has a clear maintainer direction.
- If you want to propose a new idea, open an issue before building something large.

## Safety Expectations

- Do not commit recordings, transcripts, local meeting notes, or `.env` files.
- Do not add background uploads, cloud storage, or third-party meeting capture behavior without clearly documenting the trust boundary.
- Keep sensitive provider keys server-side only.

## Pull Request Notes

Please include:

- what changed
- why it matters
- what you verified
- any remaining privacy, permissions, or provider-risk boundaries

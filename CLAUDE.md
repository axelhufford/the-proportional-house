# The Proportional House

proportionalhouse.org shows the U.S. House under proportional representation. A
Python pipeline (`data-pipeline/`) writes JSON and static pages to `public/`, and a
React app (`src/`) reads them. It runs on Cloudflare Pages, with a small API in
`functions/`.

This repo is public. Never commit drafts, private notes, keys or `.env` files.

## Working from two computers

The owner works on this repo from a Mac and a Windows PC, and automated updates
also commit to `main`.

- Start each session with `git fetch`, and pull if behind. If the branches have
  diverged, stop and say so.
- Commit finished work at the end of a session. Ask the owner before pushing to
  `main`.
- The scheduled results updates run on one computer only. Don't recreate them on
  another, or both could push. They need a clean working tree on `main`, so do
  longer work on a branch in a separate worktree.
- Scripts must work on macOS, Windows and Linux (GitHub Actions).

## Commands

```bash
npm ci                                                  # install
npm run dev                                             # local site
npm test                                                # site tests
node scripts/python.mjs -m pytest tests/ -q             # pipeline tests
npm run build && npm run check:dist                     # build, then check it
npm run check:phone                                     # phone layout, needs Chrome
npm run pipeline                                        # refresh the data
```

`scripts/python.mjs` runs Python from `.venv` on any system, and prints the setup
steps if `.venv` is missing. The pipeline rewrites files in `public/`. Don't commit
those: every deploy regenerates them.

The committed pages in `public/` can be out of date, so run `npm run pipeline` and then
`npm run build` before `npm run check:phone`. Otherwise it can report problems the live
site doesn't have, such as `/retrospectives` scrolling sideways at 320px on Windows.
Afterwards, discard only the files the pipeline changed.

To test the API, redirects and headers, build and then run
`npx wrangler pages dev dist --port 8790 --compatibility-date=2025-01-01`. It doesn't
reproduce Cloudflare's cache, or the CORS header Cloudflare adds to static files.

## Publishing

Publish only by pushing to `main`. GitHub Actions runs the tests and the pipeline,
builds and deploys. Don't use `npm run deploy` or `wrangler pages deploy`: they skip
those checks, and the next automatic run replaces what they published.

After a push, confirm that a run started for that exact commit and passed, then check
the live site. (A push that touches only files outside the workflow's `paths` list,
such as this one, doesn't start a run.) Never put GitHub's skip token in a commit
message, even to describe it: the deploy is silently skipped.

## Data rules

- Never publish made-up or synthetic numbers. A reconstruction from real, dated
  inputs is fine if it is labeled as one.
- The final 2026 projection in `data-pipeline/frozen/2026/` is never recomputed or
  edited.
- 2026 results come only from `data-pipeline/results/house_2026.csv`, and every number
  needs a source. Read `data-pipeline/results/README.md` before touching results.
- "Actual" in the projection and the v1 API is the November 2024 result, on purpose:
  a resignation shouldn't change a claim about the electoral system. Current
  membership (`house_composition.json`) is separate and display-only.
- Other tools read `/api/v1`. Don't change or remove its fields; breaking changes go
  in `/api/v2/`.
- No source publishes state-level generic-ballot averages. If state polls are ever
  added, enter them by hand from each pollster's own release (Emerson, Marquette Law
  School, Civiqs), and check that the poll is of the state, not the nation.

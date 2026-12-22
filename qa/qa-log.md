# QA log: proportionalhouse.org

Branch `qa/full-pass-2026-12`, worktree `.claude/worktrees/qa` (kept apart from the main folder because the 9 AM and 10 AM scheduled tasks commit to `main` there).
Status Dec 21, 2026: **discovery only, stopped early by a usage limit. No site code has been changed.**

## Baseline (saved, not committed, in `qa/local/`)
- `baseline/prod/`: production data files, API responses, 59 sitemap pages, `/sandbox`.
- Frozen projection: `meta.election.final_projection.sha256` = `7d209ae74a577f20a589d726f884eb2fe21c1440eb55280eb408f5a4fd6c2d34`
- File hashes (sha256) in `data-pipeline/frozen/2026/`: manifest `0f17d858...6108`, polling_trend `0e93d7e7...c557`, projection `15188636...4432`.
- 2026: elected D 260 / R 175; PR D 250 / R 185; 48 certified, IN and NH provisional. Final projection D 240 / R 195 at D+8.933. 2024: D 215 / R 220, PR D 213 / R 222.
- A local build matches production data except timestamps; `/api/v1/projection.json` and `.csv` are byte-identical.
- Local pipeline 7 s, build 16 s, dist 6.4 MB. CI runs about 1.5 min, usually twice a day (cron, plus the daily results push). Step 8 speed measurements NOT done.

## How to resume
- `qa/local/tools/build.sh <name>` copies the worktree to the scratchpad, then runs the pipeline and build there (never build in the worktree: it rewrites `public/`). Paths in the tools point at the old session scratchpad; change them first.
- Serve with `npx wrangler pages dev dist --port 8788`. It works now (macOS is 27, the old "can't run" note is out of date) and includes the API.
- `capture.mjs` (screenshots + checks), `sheets.py` (slices), `links.mjs` (links/anchors), `ext.sh` and `extshots.mjs` (external links). `BRIEF.md` is the reviewers' brief.
- 14 reviewers (visual, features, share/API, accessibility, copy, contradictions) were started and stopped before any reported. Rerun all of them.

## Covered
- Scripted: 75 URLs x 3 (Chromium laptop, Chromium phone, WebKit phone). No horizontal overflow, missing images, missing alt attributes or stray undefined/null/NaN.
- By eye: home page only, laptop and phone, from reduced-size images.
- Links: 165 internal, 68 external requested (includes all state result sources).
- Read in full: Home, Methodology, About, routeMeta, state page template, results components, methods.ts.

## Issues (all OPEN)
| Sev | Where | Problem | Cause |
|---|---|---|---|
| high | /embed/state/CA | 404 in production; Methodology tells people to use `CA`. Only lowercase works | Methodology.tsx:703; check StateDetail Embed button and embedSnippet.ts |
| high | /about | Says 2026 votes come from Wikipedia. Code uses AP via NBC News while counting, the state's official results once certified | About.tsx:38 |
| high | /about, /methodology | 12 seats at 55/45 is not 8-4 under D'Hondt; confirm with allocation.ts and pick an example that differs | About.tsx:72, Methodology.tsx:361 |
| high | /about | "55/45 in 10 seats = 6 D + 4 R" is an exact Sainte-Lague tie for the last seat (55/11 = 45/9); use another example | About.tsx:25 |
| high | /methodology | Says the frozen projection was published "that morning"; it was Nov 2, 9:30 PM ET | Methodology.tsx:503-508 |
| high | Sandbox table | Note says MMP may exceed 435. methods.ts always returns exactly the House size | MethodComparisonTable.tsx footer |
| med | 6 pages | "Skip to main content" goes nowhere on rankings, methodology, about, electoral-college, senate, circuits (`#main` exists only on Home) | Layout.tsx |
| med | /about, /methodology | Pre-election wording: nightly job, 48-hour banner, "updates daily until Election Day", "Today that band is" | About.tsx:33,103; Methodology.tsx:503,555 |
| med | 404 page | Says the national map is "updated daily" | public/404.html |
| med | /methodology | "First divisor" should be second divisor | Methodology.tsx:357 |
| med | /methodology, /about | ~25% / ~17% needed in 3- / 5-seat districts looks like the D'Hondt figure; the model uses Sainte-Lague. Compute and fix | Methodology.tsx:302, About.tsx:68 |
| med | home | "-10 D" uses a hyphen | ResultsSummary.tsx |
| med | polling chart | "final: D+8.9" label is drawn over dots | PollingTrendChart.tsx |
| med | all pages | Footer/state-list links and nav are under 24 px tall on phones | Layout.tsx, generate_state_og.py |
| low | all pages | Chrome console warning for obsolete `interest-cohort` | public/_headers |
| low | /electoral-college etc. | Some straight apostrophes ("D'Hondt") found by script; locate | grep |
| low | charts/maps | 10 px labels; 7.8 px info icon | various |
| low | text | AI-isms seen: "The striking finding", "swing-state magic", many em dashes, "v1"/"v3"/"pipeline" | About.tsx, Methodology.tsx |

## Questions for the owner so far
- State embeds show the final projection against 2024, while state pages show 2026 results. Intended?
- State pages and /retrospectives have no analytics tag. Intended?

## External links not verified (blocked automated requests; open by hand)
OH, MI, NY, WI, NV, MD, ME, IA, SC, WV, OK result pages; Harvard Dataverse DOI. TX's link opened without results and LA's opens on "Unofficial Results"; both need a look. ID's page still reads "UNOFFICIAL RESULTS" although Idaho is marked certified: check against certifications_2026.csv.

## Remaining
Steps 3-6 beyond the above, then all of 7 (fixes), 8 (efficiency), 9 (tests, full rerun) and 10 (report).

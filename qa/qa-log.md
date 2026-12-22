# QA log: proportionalhouse.org

Branch `qa/full-pass-2026-12`, worktree `.claude/worktrees/qa`. Updated Dec 22, 2026. **Not pushed, merged or deployed.**

## Status
- Steps 1-9 done. 293 review findings, 57 from browser testing and 32 from the final review are fixed, except those marked otherwise below.
- A last review of the final fixes found 2 more (a same-morning certification blocking deploys; embeds failing in sandboxed frames in Chrome). Both fixed.
- Final pass on the finished build: 75 pages x 7 setups (Chromium laptop, phone, 320, 768, 2560, dark phone; WebKit phone). No errors, failed requests, missing images, overflow or stray values. All 241 laptop and phone screenshot sheets viewed, then the pages changed afterward.
- 934 site tests, 627 pipeline tests, `check:dist` and `check:phone` pass. Frozen hash, published numbers and API match the baseline.

## What remains
The owner's decisions in the final report. Not tested: real phones, Firefox, a real screen reader, printing from Safari, Cloudflare's own cache, and the changed workflow steps in GitHub Actions.

## Owner-approved changes after the release (Dec 22)
- **Vermont 2024:** pages about the 2024 election use the votes cast, D 67.6% / R 32.4%, not the presidential vote (66.0% / 34.0%). Seats are the same. The frozen projection, its 2024 baseline and the API keep the published figure, and so does the national margin of R+2.51; with Vermont's votes it would be R+2.48.
- **Sandbox embeds:** `?ballot=8.9` is the 8.933 polling average, as in the Sandbox: 240/195, not 238/197.
- **Past shares, rounded once:** retrospectives.json stored shares to four decimals and pages rounded again. It now stores six, like the baseline files. In the map's state panel 11 past results change by 0.1: DE 2016, IA 2018, CT and SC 2020, AR and KS 2022, CA, ID, KS, NY and PA 2024. On the state pages, four do: DE 2016, CT and SC 2020, PA 2024. All 250 now print the same in both places. No seats change.
- **Rankings on the 2026 results:** the boards and table compare the House elected in 2026 with PR of the same vote, from results_2026.json only. Uncertified states are marked provisional and the marks clear by themselves. Three reviewers recomputed every rank and figure from the raw votes: no mismatches; four wording points fixed.
- **One analytics property:** the state pages, retrospectives and 404 page carry the same Cloudflare tag as the app. Cloudflare's automatic tag, which reports to a second property, is to be turned off once these are live.

## Final review findings (full text: qa/local/fix/result3.json)
| Sev | Problem | Status |
|---|---|---|
| high | State panel names the wrong method in the Results and Retrospective views after the Sandbox method was changed | fixed |
| medium | Retrospective downloads, Embed, Share on X and Save as image are switched off by leftover Sandbox settings | fixed |
| medium | Back can land mid-page on a page the reader never scrolled | fixed |
| low | Embed code copied from the Sandbox under the likely-voter average shows a different House | fixed |
| low | The logo resets everything except the Retrospective year | fixed |
| medium | On phones, tapping a state in the national embed shows nothing | fixed |
| medium | Printing or saving a PDF of Home on a phone without scrolling gives two empty gray boxes instead of the charts | fixed |
| low | A state's hover card stays over the map after a phone reader closes its sheet with Back | fixed |
| low | On tablets the details card still covers Michigan, Wisconsin and Minnesota on the Electoral College, Senate and Circuits maps | fixed |
| low | In Chrome, clicking or tapping a state draws a bright blue rectangle around it | fixed |
| medium | New blocking link check turns a failed prerender of /methodology into a blocked deploy | fixed |
| medium | Weekly schedule misses the January 3 changeover: the site keeps the 119th Congress until about January 10, then labels week-old membership 'Today' | fixed |
| medium | Failure recovery restores public/data only, so state pages, share cards and llms.txt ship numbers from another date (existed before this branch) | fixed |
| low | A push that changes only scripts/ does not start the workflow, though those scripts can now block a deploy | fixed |
| low | A mistyped source_url in the results CSV crashes the new link check and blocks the results deploy | fixed |
| low | Two new tests will stop all deploys once the next cycle's projection is snapshotted | fixed |
| medium | In Safari (every iPhone, and Safari on Macs) the preloaded data files are downloaded twice and the preloads are never used | fixed |
| low | A change to scripts/ alone does not deploy, and the wait is now up to a week instead of a day | fixed |
| low | The Sandbox page without JavaScript still has a garbled line: “Hypothetical : D+8.9 · : R+2.5 · applied: …” | fixed |
| low | The Electoral College page without JavaScript keeps a caption for a marker and buttons that are not there | fixed |
| medium | Retrospectives page: a new sentence describes the last table column backwards | fixed |
| medium | Projection history chart: the spoken summary gives a wrong highest value for MMD-3 and MMP-50 | fixed |
| medium | Final projection view says "Control of the House itself would flip at R+0.6" | fixed |
| low | The undated "Today: D x / R y" chamber count can now be a week old | fixed |
| low | Final projection view: "LV only" is not explained, and the polling note is jargon with em dashes | fixed |
| low | Senate slider reads "1 smallest state" | fixed |
| low | "The proportional Electoral College" is capitalized differently in the 404 page links | fixed |
| medium | Home will say "Today: D … / R …" about House membership that can be a week or more old | fixed |
| low | With the weekly schedule, the 120th Congress won't show until about Jan 10, but the runbook says Jan 4 | fixed |
| low | certify.py crashes if a state is entered before noon Eastern on the day it certifies | fixed |
| low | About still says the 2026 results change "when a state certifies" after all 50 have | not a problem |
| low | Scorecard subtitle switches to the awkward "the 2026 certified results" | not a problem |
| low | The national embed's state table and the no-JavaScript state links still run in postal-code order | fixed |

## Efficiency (original → final, Dec 22; phone = slow 4G, 4x slower CPU; median of 5, runs alternated)
| Page | Phone: main content, ms | Laptop, ms | Layout shift, phone | KB | Requests |
|---|---|---|---|---|---|
| / | 3060 → 2244 | 328 → 228 | 0 → 0.002 | 484 → 365 | 21 → 16 |
| /retrospective | 3100 → 2256 | 280 → 236 | 0 → 0 | 364 → 356 | 17 → 14 |
| /sandbox | 2556 → 1848 | 152 → 152 | 0 → 0.002 | 364 → 356 | 17 → 14 |
| /rankings | 1880 → 1840 | 164 → 116 | 0.275 → 0 | 353 → 356 | 15 → 14 |
| /methodology | 1772 → 1724 | 96 → 88 | 0.312 → 0 | 358 → 337 | 15 → 13 |
| /electoral-college | 2880 → 2116 | 136 → 132 | 0.275 → 0.002 | 396 → 387 | 15 → 15 |
| /senate | 1728 → 1700 | 136 → 128 | 0.368 → 0.042 | 350 → 353 | 15 → 15 |
| /circuits | 1732 → 1704 | 124 → 120 | 0.41 → 0.021 | 349 → 352 | 15 → 15 |
| /state/ca | 268 → 244 | 36 → 36 | 0 → 0.002 | 3 → 102 | 1 → 4 |
| /retrospectives | 248 → 244 | 32 → 32 | 0 → 0.033 | 3 → 102 | 1 → 4 |
| /embed/national | 2100 → 2224 | 112 → 116 | 0 → 0 | 291 → 295 | 12 → 12 |
| /embed/state/ca | 1688 → 1676 | 68 → 64 | 0 → 0.001 | 205 → 209 | 10 → 10 |

- Moving between pages inside the site: about 345 → 57 ms or less (React's placeholder hold removed).
- Sandbox slider, phone: 12.4 → 12.1 ms per step. Map hover: 0.7 → 0.7 ms.
- Kept: one copy of each font; early data requests on 4 pages (Safari included); charts load when near; shared requests; data files without indentation; shared map outlines; no forced layout in scroll boxes; own page loader; unused packages removed. Deployed size 6.3 → 5.7 MB, 221 → 209 files.
- Tried and undone: preloading fonts (0.4 to 0.7 s slower); splitting Home into its own script, three ways (Home 0.3 to 0.7 s slower; embeds would have been about 50 KB lighter); early data requests on Rankings, Circuits and embeds; weekly schedule (House membership line would go stale).
- Worse: state pages and /retrospectives load about 100 KB of fonts on a first visit, for a consistent look. Rankings blocks the phone's processor for 276 ms while loading, up from 192.

## All review findings
| ID | Sev | Where | Problem | Status |
|---|---|---|---|---|
| vis-app#0 | high | /sandbox?color=distortion&minor1=prog:8.0:85:15&minor2=af:9.0:15:85&me | Sandbox map key is wrong when a minor party is on and Color by is set to Distortion | fixed |
| vis-app#1 | high | /sandbox?minor1=prog:8.0:85:15&minor2=af:9.0:15:85&method=mmp-50&house | Sandbox headline names one party as the winner of the shift when most seats go to new parties | fixed |
| vis-app#2 | high | Every app page, 390x844 (iPhone 14), WebKit and Chromium | Header search box collapses to an empty 26px pill on most phones | fixed |
| vis-app#3 | high | /methodology, all devices | Methodology describes homepage controls that are not on the homepage | fixed |
| vis-app#4 | high | /rankings, all devices | Rankings are 2024 results and the pre-election projection, but read as current | fixed |
| vis-app#5 | medium | /retrospective?year=2016 to 2024, all devices | Retrospective pages call real past results projected | fixed |
| vis-app#6 | medium | /retrospective?year=2018 (also 2016, 2020, 2022), screen reader | Hidden map table for screen readers says 2024 on every past year | fixed |
| vis-app#7 | medium | /sandbox with one or two minor parties, all devices | Minor-party map: stripes and pale tints are not explained by the key | fixed |
| vis-app#8 | medium | /electoral-college, all devices | Electoral College page: wrong claim about Maine and Nebraska | fixed |
| vis-app#9 | medium | /rankings, all devices | Rankings: top list leaves out one-seat states without saying so | fixed |
| vis-app#10 | low | /rankings, all devices | Rankings: two of the four lists show the same ten states | left: public anchor; text now explains the list |
| vis-app#11 | medium | /rankings, 390 and 320 wide | Rankings cards are squeezed on phones | fixed |
| vis-app#12 | medium | /rankings, 390 wide; headers on all devices | Rankings table: hidden columns and mixed-case headers | fixed |
| vis-app#13 | medium | /sandbox, 390 wide | Sandbox comparison table is cut off on phones | fixed |
| vis-app#14 | medium | /circuits, 390 wide | Circuits page: both switches are cut off on phones | fixed |
| vis-app#15 | medium | /circuits, all devices | Circuits map: 5th and 10th Circuits have almost the same color | colors fixed; numbers on the map would be new |
| vis-app#16 | medium | /circuits, all devices | Circuits page says the 9th Circuit is the entire West | fixed |
| vis-app#17 | medium | /methodology, 1440x900 | Methodology side menu does not stay in view on laptops | fixed |
| vis-app#18 | medium | /methodology against /state/ca panel and /embed/state/ca | Two different California swings | fixed |
| vis-app#19 | medium | /retrospectives, 320 wide; splits at 390 | /retrospectives overflows sideways on small phones | fixed |
| vis-app#20 | medium | /retrospectives and /no-such-page, all devices | /retrospectives and the 404 page look like another site | fixed |
| vis-app#21 | medium | Rankings, Circuits, Senate, Electoral College, Sandbox; all devices | Light gray text is too faint | fixed |
| vis-app#22 | medium | /, 390 wide | Dot map state labels are unreadable on phones | partly: seat dots stay small on phones |
| vis-app#23 | low | /, all devices | Dot map note names the wrong states | fixed |
| vis-app#24 | medium | /electoral-college, all devices | Electoral College map has no color key | fixed |
| vis-app#25 | medium | /embed/national, 390 and 320 wide | National embed: numbers break across lines on phones | fixed |
| vis-app#26 | low | /sandbox, 768 wide | Sandbox summary splits party and number at tablet width | fixed |
| vis-app#27 | low | /electoral-college, 390 wide | Electoral College table wraps badly on phones | fixed |
| vis-app#28 | low | /methodology, all devices | Methodology puts the Sandbox comparison table in the wrong place | fixed |
| vis-app#29 | low | /methodology, all devices | Methodology has developer wording and mixed number formats | fixed |
| vis-app#30 | low | /, all devices; worst at 390 | Projection chart has uneven axes | fixed |
| vis-app#31 | low | /, all devices | Final average label is hard to read in the polling chart | fixed |
| vis-app#32 | low | /retrospective, laptop and phone | Retrospective bar chart does not scale well | fixed |
| vis-app#33 | low | /, /sandbox, /rankings, embeds; all devices | Two blues and two reds for the same parties | fixed |
| vis-app#34 | low | State tooltip on /, /retrospective and /sandbox; /sandbox summary; /em | Two minus signs in use | fixed |
| vis-app#35 | low | /, /sandbox and all app footers, 320 wide | Small alignment faults at 320 wide | fixed |
| vis-states-1#0 | high | /state/al, /state/ca, /state/fl (2024 row and † footnote), all devices | 2024 shows no uncontested-race mark on Alabama, California and Florida; Methodology says only four races lacked an opponent | fixed |
| vis-states-1#1 | medium | /state/la, /state/vt, /state/wa footnote under the table, all devices | † footnote says 2024 votes "count as cast" for Louisiana, Vermont and Washington, but those races were estimated | fixed |
| vis-states-1#2 | medium | All 13 pages (vote line and table note), all devices; same for all 48  | Certified states show no source for the 2026 vote | fixed |
| vis-states-1#3 | medium | /state/ca, /state/fl 2026 row and footnote, all devices; also MA, NJ,  | 2026 uncontested races are not marked for California (10) and Florida (1) | fixed |
| vis-states-1#4 | medium | /state/ak lede, vote line and table note, all devices; the wording is  | Alaska: seats are said to follow "the certified vote", but 45% of that vote is left out without saying so | fixed |
| vis-states-1#5 | medium | All 13 pages, 390px (WebKit and Chromium) and 320px (WebKit) | Phone: every percentage pair in the table breaks between "R" and its number | fixed |
| vis-states-1#6 | medium | Paragraph above "Every state", all pages, all devices | Projection date is printed as 2026-11-02 | fixed |
| vis-states-1#7 | low | /state/al, ar, ca, co, de at 390px, WebKit and Chromium | Phone: the button's arrow drops alone onto a second line | fixed |
| vis-states-1#8 | low | All pages: site name at top, table note, closing paragraph, footer | Small grey text is below the 4.5:1 contrast minimum on the cream background | fixed |
| vis-states-1#9 | low | /state/al, ar, az, ca, fl, ga table, all devices; also the footnote li | † makes its rows taller and drops the year below the other cells | fixed |
| vis-states-1#10 | low | State pages and /og/state-XX.png; not shown by today's data (no such s | If a seat goes to neither major party, the stat boxes, description and share image drop it | fixed |
| vis-states-1#11 | low | /og/state-AL, AR, FL, GA, ID.png (navy) against CA, CO, CT, HI, IA (re | Share image colors a Democratic gain navy but a Republican gain red | fixed |
| vis-states-1#12 | low | All 13 /og/state-XX.png | Share image labels are small and pale | fixed |
| vis-states-1#13 | low | All pages: meta, Open Graph and Twitter descriptions against page text | Two formats for the same seat split | fixed |
| vis-states-2#0 | high | http://localhost:8788/state/la and /state/ma, all devices (same cause  | 2024 uncontested marks are wrong: Louisiana's footnote is false, and Massachusetts' 7 races without a Republican are unmarked | fixed |
| vis-states-2#1 | high | http://localhost:8788/methodology (contradicts the site's own sources; | Methodology's list of uncontested 2024 races is factually wrong, including Vermont, which had a Republican | fixed |
| vis-states-2#2 | medium | http://localhost:8788/state/ma, all devices (also CA 10, FL 1, NJ 1, P | The 2026 row never gets the uncontested mark: Massachusetts had 4 such races | fixed |
| vis-states-2#3 | medium | http://localhost:8788/state/il and the other 11 certified states in th | Certified states show vote totals with no source link | fixed |
| vis-states-2#4 | medium | All 13 state pages (all 50 affected), iPhone 390px, WebKit and Chromiu | Phone: the table separates "R" from its percentage in every row | fixed |
| vis-states-2#5 | medium | /state/ky, la, md, mi, mn, mo, mt (arrow alone) and /state/ma, ms ("ma | Phone: the button's arrow drops onto a line of its own | fixed |
| vis-states-2#6 | medium | All 13 state pages, closing note, all devices | Projection date is shown in computer format: "made 2026-11-02" | fixed |
| vis-states-2#7 | medium | All 13 state pages, most visible on /state/ma (133,865 other, 5.3%) an | The page lists votes for other candidates but does not say they are left out of the PR seats | fixed |
| vis-states-2#8 | low | All 13 state pages, all devices: site name at top, table notes, closin | Small grey text is below the 4.5:1 contrast minimum | fixed |
| vis-states-2#9 | low | http://localhost:8788/og/state-XX.png, all 13 cards | Share images: labels are tiny and faint, and the two parties' shift lines are colored differently | fixed |
| vis-states-2#10 | low | All state pages with a dagger, for example /state/il and /state/la; he | Dagger pushes its row out of line, and headings leave one word on the last line | fixed |
| vis-states-2#11 | low | Template branch, tested with Indiana changed to D 3, R 5, 1 other | Not triggered today: a seat won by another party would vanish from the tiles, description and share image | fixed |
| vis-states-3#0 | high | /state/nc, /state/nv, /state/ok, /state/pa (all devices); also /method | 2024 rows carry no † although NC, NV, OK and PA had 2024 races with no major-party opponent; Methodology says only four such races existed | fixed |
| vis-states-3#1 | medium | /state/wa, /state/vt, /state/la (all devices) | † footnote says 2024 votes 'count as cast' where they were actually replaced | fixed |
| vis-states-3#2 | medium | 11 of my 12 state pages (all but /state/nh); by data and template, all | Certified states show no source or link for their 2026 votes | fixed |
| vis-states-3#3 | medium | /state/nj, /state/pa (all devices); by data also ca, fl, ma, wi | 2026 uncontested races are not marked in the table | fixed |
| vis-states-3#4 | medium | /state/* at 390px, WebKit and Chromium | Phone table splits 'R' from its percentage in every row | fixed |
| vis-states-3#5 | medium | /state/* lede (all devices); clearest on /state/nc and /state/nv | 'The final pre-election projection was D 7 · R 7' does not say it projected seats under PR | fixed |
| vis-states-3#6 | low | /state/* closing note; on laptop it splits as '2026-' / '11-02' | ISO date in running text, and it breaks across lines | fixed |
| vis-states-3#7 | low | /state/* (all devices): site name at top, table note, closing note, fo | Muted text is below the 4.5:1 contrast minimum | fixed |
| vis-states-3#8 | low | /og/state-XX.png for all 12 states | Share image: small labels are faint, and D and R shifts are not coloured alike | fixed |
| vis-states-3#9 | low | /state/ne, /state/ny, /state/ok at 390px | Button arrow drops alone to a second line on phones | fixed |
| vis-states-3#10 | low | /state/* (all devices) | 'PR' and 'Sainte-Laguë' are used without an explanation | fixed |
| vis-states-3#11 | low | /state/nv (all devices) | Nevada's certified total omits one county's votes in NV-2 and the page does not say so | fixed |
| vis-states-3#12 | low | /state/nh vs. the other 11 pages (all devices) | Same map, two descriptions: the closing note depends on the state's status | fixed |
| vis-states-3#13 | low | Template only; no state has other_seats now | Unused branch: a seat won by a third party would be dropped from the description, cards and share image | fixed |
| vis-states-4#0 | high | http://localhost:8788/state/vt (laptop and phone), 2024 row and dagger | Vermont 2024 is marked as having no major-party opponent, and its vote share is an estimate, but a Republican ran and got 104,451 votes | fixed |
| vis-states-4#1 | high | http://localhost:8788/state/wa and /state/vt (laptop and phone); by th | The dagger footnote says 2024 votes 'count as cast', but the 2024 dagger marks exactly the races whose votes were replaced | fixed |
| vis-states-4#2 | high | http://localhost:8788/state/tx (laptop and phone), 2024 row and footno | Texas 2024 shows no dagger although 8 races had no Democrat or no Republican; the site counts only 4 such races nationally | fixed |
| vis-states-4#3 | medium | All 12 pages, e.g. http://localhost:8788/state/tx, vote line (laptop a | Certified states have no source link for their 2026 votes | fixed |
| vis-states-4#4 | medium | http://localhost:8788/state/wi (laptop and phone), 2026 row | Wisconsin's 2026 row does not flag its one-party race | fixed |
| vis-states-4#5 | medium | All 12 state pages, iPhone 390px; worse at 320px | On phones the vote column splits 'R' from its percentage | fixed |
| vis-states-4#6 | medium | All 12 state pages, closing note (laptop and phone) | The projection date is printed as '2026-11-02' | fixed |
| vis-states-4#7 | medium | http://localhost:8788/state/wa (laptop and phone), footnote | 'No major-party opponent' is untrue for Washington's same-party races | fixed |
| vis-states-4#8 | medium | All state pages: site name at top, table notes, closing note, footer ( | Gray small text on the cream background is below the WCAG AA contrast minimum | fixed |
| vis-states-4#9 | medium | Not triggered by current data (no other seats in 2026); template branc | A seat won by another party would vanish from the boxes, the meta description and the share image | fixed |
| vis-states-4#10 | low | http://localhost:8788/og/state-SC.png, TN, TX, UT, WI, WV compared wit | Share images color the two parties' gains differently, and the small labels are faint | fixed |
| vis-states-4#11 | low | All 12 state pages: box label, table heading, table note | 'PR' is used without being spelled out | fixed |
| vis-states-4#12 | low | Meta, Open Graph and Twitter descriptions of all 12 state pages | Search and share descriptions write seat splits differently from the page | fixed |
| vis-states-4#13 | low | Phone: /state/vt, /state/wi, /state/wy button; laptop and phone: secti | Small wrapping and alignment faults | fixed |
| feat-home#0 | high | /sandbox, WebKit laptop 1440x900 | Dragging the Sandbox ballot slider crashes the page in Safari | fixed |
| feat-home#1 | high | / laptop chromium | Home page first shows the old projection headline, then swaps to the results | fixed |
| feat-home#2 | high | / with results_2026.json aborted, 404 or invalid | If the results file fails to load, the old projection is shown as current with no notice | fixed |
| feat-home#3 | high | /retrospective, /retrospective?year=2016, /?color=distortion; laptop a | Browser Back does not close a state panel outside the plain home page | fixed |
| feat-home#4 | high | Masthead, 390 to 430 px wide, WebKit and chromium (measured on /) | State search box collapses to a blank sliver on most current phones | fixed |
| feat-home#5 | medium | /retrospective, all years, all devices | Retrospective calls past results 'projected' | fixed |
| feat-home#6 | medium | /retrospective?year=2016 | Map table for screen readers labels every past year 'As elected (2024)' | fixed |
| feat-home#7 | medium | / and /?color=distortion; IN and NH panels | 'So far' and 'races called' wording remains although every race is called | fixed |
| feat-home#8 | medium | Glossary terms on the home page; both phone engines, and laptop | Glossary terms do not open on the first tap | fixed |
| feat-home#9 | medium | / at 390 px, main map and seat dot map | Small Northeast states cannot be tapped reliably on a phone | fixed |
| feat-home#10 | medium | / 'How the projection moved', all devices | Final point on the projection chart is dated Nov 3, not Nov 2 | chart shows Nov 2; public history data keeps its UTC date |
| feat-home#11 | medium | /?state=AK and the 'How the final projection compares' table | Alaska's 14.3% Democratic share has no explanation | fixed |
| feat-home#12 | medium | /?color=distortion, then masthead Map, then Back; laptop | Going back after 'Map' leaves the wrong color setting | fixed |
| feat-home#13 | medium | /retrospective?year=2016 and /sandbox?ballot=-3.0, CSV and JSON button | Downloads from Retrospective and Sandbox look like the official projection | fixed |
| feat-home#14 | medium | /retrospective?year=2016&state=TX, Share on X | Sharing a state from a past year posts that year's number without the year | fixed |
| feat-home#15 | medium | / in results view | Map descriptions for screen readers still say 'projected' in the results view | fixed |
| feat-home#16 | low | / hero and summary line | Update time shows a placeholder noon | fixed |
| feat-home#17 | low | Print view of /, /retrospective and / with California open | Printed pages lose selected buttons, and an open state panel covers every page | fixed |
| feat-home#18 | low | Masthead search, laptop | State search gives no answer when nothing matches | fixed |
| feat-home#19 | low | / with polling_trend.json failing | Polling chart says 'Loading polling trend…' forever if its file fails | fixed |
| feat-home#20 | low | / and /retrospective with JavaScript off | Without JavaScript, labels appear for controls that are not there | fixed |
| feat-home#21 | low | /retrospective trend chart, laptop keyboard | Keyboard focus smears the text in the past-years chart | fixed |
| feat-home#22 | low | / charts | Phone chart hint says 'hover', and the polling description disagrees with the caption | fixed |
| feat-home#23 | low | /?avg=lv | Old ?avg=lv links show an unlabeled different average | fixed |
| feat-sandbox#0 | high | /sandbox, 'Two new parties' chip, and the home chip 'What if both flan | With extra parties on, the big headline reports only the Democratic change, so it can be false | fixed |
| feat-sandbox#1 | high | /sandbox and /sandbox?ballot=8.9 (laptop) | The same 'D+8.9' gives 240 or 238 Democratic seats, and links do not reproduce the 238 version | fixed |
| feat-sandbox#2 | high | /sandbox?ballot=-10, national summary download icon (laptop chromium). | 'Save as image' in the national summary does nothing: the site's own security policy blocks it | fixed |
| feat-sandbox#3 | high | /sandbox?ballot=-10, CSV and JSON buttons (laptop) | Hypothetical Sandbox numbers download as 'proportional-house-projection' and look like the real projection | fixed |
| feat-sandbox#4 | high | /sandbox, open Texas, press Back (laptop chromium; phone WebKit and ch | Browser Back does not close the state panel | fixed |
| feat-sandbox#5 | high | /sandbox?method=mmd-2 (laptop); same claim on /methodology | False claim: 2-seat districts do not 'approach today's single-member map' | fixed |
| feat-sandbox#6 | high | /sandbox?color=distortion&minor1=prog:6:85:15&ballot=0, and the same w | With an extra party on, the map mixes two color schemes but the legend describes one | fixed |
| feat-sandbox#7 | high | /sandbox with any method, party or House-size change (all devices) | The screen-reader table of states ignores method, extra parties and House size | fixed |
| feat-sandbox#8 | medium | /sandbox?method=mmd-7 and /sandbox?method=mmp-30 (laptop) | The method note still describes the preset after the slider moves | fixed |
| feat-sandbox#9 | medium | /sandbox?minor1=prog:6:85:15&minor2=custom:8:50:50:6E6E6E:Forward%2520 | 'None clears your threshold' is shown when the parties do clear it | fixed |
| feat-sandbox#10 | medium | /sandbox?ballot=0&minor1=prog:25&minor2=af:0.5&minor3=custom:1:0:100&t | 'Splits the House across N parties' counts parties with no seats | fixed |
| feat-sandbox#11 | medium | /sandbox?minor1=custom:12:50:50:6E6E6E:Greens (laptop, phone) | The seat diagram caption shows 'CUSTOM-1' instead of the party's name | fixed |
| feat-sandbox#12 | medium | /sandbox?state=TX&method=mmd-3&ballot=-10 (laptop) | The state panel's X post ignores the scenario and does not say it is hypothetical | fixed |
| feat-sandbox#13 | medium | /sandbox?state=NV&minor1=prog:6:85:15&threshold=0, also state=WY and s | The state panel hides an extra party's votes when it wins no seat there | fixed |
| feat-sandbox#14 | medium | /sandbox?house=wyoming, hover Texas (laptop) | In a bigger House, the hover card's change does not match the numbers beside it | fixed |
| feat-sandbox#15 | medium | /sandbox?minor1=prog:6:85:15 (all devices) | Map labels for screen readers leave out extra parties and always say 'under PR' | fixed |
| feat-sandbox#16 | medium | /sandbox (all devices) | Several Sandbox labels say 'as elected' without saying 2024 | fixed |
| feat-sandbox#17 | medium | /sandbox with any extra party, non-PR method or House size (all device | 'Share & export use the canonical … projection' sits next to buttons that are disabled | fixed |
| feat-sandbox#18 | medium | /sandbox?minor1=custom:8:50:50:6E6E6E:50%25+off (laptop) | A link with a plain percent sign in a party name crashes the page | fixed |
| feat-sandbox#19 | low | /sandbox?ballot=0.0&method=mmd-3&state=TX (laptop) | 'Similar distortions' links leave the Sandbox and land on different numbers | fixed |
| feat-sandbox#20 | low | /sandbox, custom party name of 200 characters (laptop) | Party name has no length limit, so an unbroken long name breaks the layout | fixed |
| feat-sandbox#21 | low | /sandbox?ballot=-10 and state panels (all devices) | Swing text gives both a sign and a direction, with a hyphen for the minus | fixed |
| feat-sandbox#22 | low | /methodology and /about (text about the Sandbox) | 'Typically by 1–3 seats per state' overstates the difference between PR formulas | fixed |
| feat-sandbox#23 | low | /sandbox?ballot=0.0 (all devices) | Awkward and slightly partisan-looking wording at an exact tie | fixed |
| feat-pages#0 | high | /methodology#limitations, all devices | Methodology lists only four 2024 House races without a major-party opponent; the project's own data shows 37 | fixed |
| feat-pages#1 | high | /rankings, all devices | Rankings presents 2024 delegations as "Now" and never says its gains come from the pre-election projection | fixed |
| feat-pages#2 | high | /methodology#sainte-lague, laptop chromium and phone WebKit | A minus sign in the calculator crashes the whole Methodology page, and a large seat count freezes the tab | fixed |
| feat-pages#3 | high | All pages with the masthead; 390 and 430 px wide, WebKit and chromium | State search box in the header collapses to a small pill on common iPhone widths | fixed |
| feat-pages#4 | medium | /rankings#most-distorted-today, /rankings#all-states; laptop, phone We | Links to a Rankings section land at the top of the page on a slow connection | fixed |
| feat-pages#5 | medium | /rankings -> any state -> Back; laptop, phone WebKit and phone chromiu | Back to Rankings always returns to the top of the page | fixed |
| feat-pages#6 | medium | /methodology#limitations, #embeds, #neutrality and others; mainly lapt | Methodology section links drift away from their heading when opened fresh | fixed |
| feat-pages#7 | medium | /electoral-college, 2008, 2016, 2020 and 2024, all devices | Electoral College table and map say Maine and Nebraska were swept in years they split | fixed |
| feat-pages#8 | medium | /electoral-college, 1996 with D'Hondt, all devices | Electoral College "no majority" markers ignore the method switch | fixed |
| feat-pages#9 | medium | /methodology#methods and the /about formulas question | The claim that the formula choice shifts results "by 1–3 seats per state" is wrong | fixed |
| feat-pages#10 | medium | /methodology#the-math | Methodology says California gains few seats from the swing; it gains the most of any state | fixed |
| feat-pages#11 | medium | /methodology#ballot-variants, #sandbox-view, #api and #embeds; /about  | Methodology and About describe home-page controls that are no longer there | fixed |
| feat-pages#12 | medium | /about, "What would the U.S. House look like under proportional repres | About says the home page shows the projected split; it shows the 2026 results | fixed |
| feat-pages#13 | medium | /circuits, caption under "Today’s circuits" | Circuits page says the 9th Circuit is "the entire West" | fixed |
| feat-pages#14 | medium | /rankings#biggest-d-gains and #biggest-r-gains | Top-ten gains boards cut off tied states alphabetically without saying so | fixed |
| feat-pages#15 | medium | /methodology#the-reveal | "Nearly every state with more than ~5 seats" is overstated | fixed |
| feat-pages#16 | medium | /methodology#sainte-lague, laptop chromium, phone WebKit and phone chr | Calculator fields cannot be emptied, and a decimal seat count contradicts itself | fixed |
| feat-pages#17 | low | /senate, slider at about 40 to 50 states | Senate slider text stops making sense past the majority | fixed |
| feat-pages#18 | low | /rankings#most-distorted-today and #all-states | The "most distorted" board leaves out one-seat states without saying so | fixed |
| feat-pages#19 | low | /circuits, intro and table | Circuits intro calls the 1st the smallest while the table shows a much smaller D.C. Circuit | fixed |
| feat-pages#20 | low | /electoral-college intro -> /methodology#limitations | Electoral College "methodology" link leads to a section that never mentions it | fixed |
| feat-pages#21 | low | /electoral-college | Wording and punctuation slips on the Electoral College page | fixed |
| feat-pages#22 | low | /methodology#sainte-lague | Calculator shows negative differences with a hyphen | fixed |
| feat-pages#23 | low | /rankings#all-states | Tied states are listed Z to A when a column is sorted high to low | fixed |
| feat-share#0 | high | /retrospective and /sandbox, all cycles and ballots; laptop Chromium,  | “Save as image” on the national summary does nothing: the site’s own security header blocks it | fixed |
| feat-share#1 | high | Embed button on /sandbox?ballot=-3.4, or on any view combining ?view w | Copied embed code never resizes when the address has two or more parameters | fixed |
| feat-share#2 | high | /retrospective?year=2016 (also the default 2024 cycle), CSV and JSON b | Retrospective CSV/JSON downloads label another year’s votes as 2024 | fixed |
| feat-share#3 | high | /sandbox?ballot=-3.4, CSV and JSON buttons | Sandbox CSV/JSON of a hypothetical looks like the site’s final projection | fixed |
| feat-share#4 | high | /sandbox?method=mmd-3&state=TX, sandbox with three minor parties &stat | State panel “Share on X” contradicts the panel in the Sandbox and never says which election it means | fixed |
| feat-share#5 | high | /retrospective?year=2016, Embed button; laptop | Embed button on a 2016–2022 retrospective copies the 2024 embed | fixed |
| feat-share#6 | high | /?state=TX, Embed button; /embed/state/tx | Embed button in a 2026 results state panel gives a different card: the old projection | fixed |
| feat-share#7 | medium | /embed/national in every single-parameter variant, in a host page; lap | National embed is always 32px too short, cutting off the credit line | fixed |
| feat-share#8 | medium | / (2026 Results), laptop and phone; /methodology#api and #embeds | The results view has no share, download or embed controls, though Methodology says it does | wording fixed; share buttons on the results view are a new feature, owner decision |
| feat-share#9 | medium | /embed/national?view=results and ?view=retrospective | Results and retrospective embeds credit the wrong sources and call results a projection | fixed |
| feat-share#10 | medium | /embed/state/ca, clicking Illinois | “See also” links in a state embed load the whole website inside the iframe | fixed |
| feat-share#11 | medium | /methodology#api vs. /api/v1/projection.json and /api/v1/history.json | API documentation leaves out history.json and several fields, and never defines “actual” | fixed |
| feat-share#12 | medium | /sandbox with a minor party, a non-PR method or another House size; la | Sandbox note says sharing uses the standard projection while every share button is switched off | fixed |
| feat-share#13 | medium | og:image / twitter:image on /senate, /circuits, /electoral-college, /r | Every page shares with the 2026 House results card, including Senate, Circuits and Electoral College | fixed |
| feat-share#14 | medium | /llms.txt (local and production are identical) | llms.txt says all results are provisional and dates the projection a day later than the site | fixed |
| feat-share#15 | medium | /embed/national at 370px wide, phone | Headline numbers break mid-pair in the national embed on phones | fixed |
| feat-share#16 | low | /state/* (50 pages), /retrospectives, 404 page | Static pages have no analytics and fewer icons than the app | open: owner decision (analytics) |
| feat-share#17 | low | /og-card.png and the national “Save as image” cards | The two seat splits run together on share cards | fixed |
| feat-share#18 | low | JSON-LD on /retrospective, /sandbox and / | Dataset markup on Retrospective and Sandbox describes the homepage projection | fixed |
| feat-share#19 | low | / after JavaScript runs | The page script removes the results sentence from the homepage’s search description | fixed |
| feat-share#20 | low | / meta description and noscript text once all_certified is true (read  | Homepage description and no-script text will still read as a partial count after certification | fixed |
| feat-share#21 | low | https://proportionalhouse.org/api/v1/projection.csv | The CSV API is cached for 4 hours in browsers, not the documented 5 minutes | documented; needs a Cloudflare cache setting, owner decision |
| feat-share#22 | low | /data/house_composition.json meta.note | house_composition.json tells readers to see a file that is not published | fixed |
| feat-share#23 | low | /sandbox?ballot=-3.4, Share on X | Sandbox X post says “a R+” | fixed |
| a11y#0 | high | every app page, phones 384-480px wide (iPhone 12-17, Pixel); WebKit an | State search box collapses to a 26px blank nub on most phones | fixed |
| a11y#1 | high | /, /sandbox, /retrospective; phone and laptop | Glossary terms do nothing on the first tap, and clicking one closes it | fixed |
| a11y#2 | high | /sandbox?minor1=prog:8.0:85:15&method=mmp-50&house=wyoming, all device | Screen-reader state table in the Sandbox gives the wrong numbers | fixed |
| a11y#3 | medium | /retrospective and /sandbox, 390px WebKit | Glossary card runs off the phone screen and makes the page scroll sideways | fixed |
| a11y#4 | medium | /retrospective?year=2016 and /, all devices | Screen-reader labels call past results '2024' and 'projected' | fixed |
| a11y#5 | medium | /?state=PA, 390px, Chromium and WebKit | Shift+Tab escapes the phone state sheet into the hidden page | fixed |
| a11y#6 | medium | / dot map, laptop; /?state=PA, laptop and phone | Closing a state panel jumps the page to the main map | fixed |
| a11y#7 | medium | all pages, both sizes; worst on /rankings and /sandbox | Small gray text is too faint on white and on cream | fixed |
| a11y#8 | medium | /sandbox with America First or Progressive Left, both sizes | Extra-party colors are hard to read as text | fixed |
| a11y#9 | medium | /rankings, /methodology, /about, /electoral-college, /senate, /circuit | Page footer jumps on load on six pages | fixed |
| a11y#10 | medium | /embed/national, all devices | National embed has 50 state buttons that do nothing | fixed |
| a11y#11 | medium | / and /?state=PA, print | Printing hides the selected tab and the map legend; an open state panel covers every page | fixed |
| a11y#12 | medium | /retrospective, all devices | Retrospective bar chart hides its year buttons from screen readers | fixed |
| a11y#13 | low | /electoral-college, /senate, /circuits, all devices | State shapes on the three companion maps have labels but no role | fixed |
| a11y#14 | low | /, /retrospective, /sandbox | Skip link on the home views skips the headline and results | fixed |
| a11y#15 | low | /retrospective, /sandbox, state panel | Copy buttons do not announce success | fixed |
| a11y#16 | low | masthead, all app pages | State search gives no message when nothing matches | fixed |
| a11y#17 | low | /electoral-college, /circuits, /methodology demo, state panel 'Show th | Data tables lack header scope and row headers | fixed |
| a11y#18 | low | /retrospectives at 320px (also 1280px at 400% zoom) | Retrospectives table runs off a 320px screen | fixed |
| a11y#19 | low | /sandbox | Sandbox section headings skip a level | fixed |
| text-app#0 | high | /about, /methodology#methods and #sainte-lague; all devices | Formula claim is wrong and contradicts itself: “1–3 seats per state” | fixed |
| text-app#1 | high | /retrospective, “Why is 2016 such an outlier?”; all devices | 2016 explainer: false statement about near-even votes, one-sided account, and a conclusion 2026 contradicts | fixed |
| text-app#2 | high | /methodology#api, #ballot-variants, #embeds, #polling-uncertainty | Methodology points readers to controls and content the home page no longer has | fixed |
| text-app#3 | high | /rankings, All 50 delegations; all devices | Rankings table calls the 2024 delegation “Now” | fixed |
| text-app#4 | high | /rankings; all devices | Rankings never says it uses the final projection, and its numbers disagree with the pages it links to | fixed |
| text-app#5 | high | /electoral-college, State by state, 2008, 2016, 2020, 2024; all device | Electoral College table says Maine and Nebraska were swept when they split | fixed |
| text-app#6 | high | /embed/national?view=results; also ?view=retrospective | Embeds of 2026 results credit the wrong sources | fixed |
| text-app#7 | high | /methodology#the-reveal | “Gerrymandered” labels are inaccurate and contradict the site’s own data | fixed |
| text-app#8 | high | /methodology#house-size | Cube root rule: “in line with most peer democracies’ legislators-per-capita” is not supported by the numbers | fixed |
| text-app#9 | medium | /about, introduction | About: introduction describes a projection site and uses “isn’t X, it’s Y” and advocacy wording | fixed |
| text-app#10 | high | /about FAQ; also in the FAQ structured data search engines read | About FAQ: pre-election answers are now false | fixed |
| text-app#11 | medium | /about FAQ | About FAQ: bloated, one-sided or advocacy answers | fixed |
| text-app#12 | medium | /about FAQ | About FAQ: Sandbox, new-party, MMD/MMP and 435 answers are long, use undefined terms, and include errors | fixed |
| text-app#13 | medium | /methodology, introduction and “The short version” | Methodology: introduction and steps ignore the 2026 results | fixed |
| text-app#14 | medium | /methodology#data-sources, #the-math, #sainte-lague | Methodology: data sources and math use developer and undefined terms | fixed |
| text-app#15 | medium | /methodology#sandbox-view | Methodology: Sandbox section uses developer talk and names no longer on the site | fixed |
| text-app#16 | medium | /methodology#methods | Methodology: allocation-methods section is long, opinionated and out of date in places | fixed |
| text-app#17 | medium | /methodology#house-size | Methodology: House expansion notes are hard to follow and address developers | fixed |
| text-app#18 | medium | /methodology#election-day; TOC :747 | Methodology: Election Day section is written in the future and present tense | fixed |
| text-app#19 | high | /methodology#polling-uncertainty | Polling-error section says “Today that band is” and omits that 2026 fell outside it | fixed |
| text-app#20 | medium | /methodology#limitations | Methodology: limitations are bloated and promise features | fixed |
| text-app#21 | medium | /methodology#api, #embeds, #neutrality | Methodology: API and embed notes miss an endpoint, the results view and what “current” means | fixed |
| text-app#22 | high | /retrospective?year=2016 (and every year) | Retrospective map says past votes are “projected” and hidden table labels every year 2024 | fixed |
| text-app#23 | medium | /retrospective, all years | Retrospective overstates the cause of the gap and has a wrong explainer line | fixed |
| text-app#24 | medium | /retrospective?year=2020, X share text and chart labels | “1 more seats” and “1 seats” in the 2020 retrospective | fixed |
| text-app#25 | medium | /sandbox?ballot=0, ?ballot=-2.5, ?ballot=-10 | Generated sentences break at a tie, at zero swing and for swings toward Republicans | fixed |
| text-app#26 | medium | home scorecard, /embed/national, page metadata, projection chart | “Frozen Nov 2” contradicts the Methodology, which says 5 a.m. on Election Day | fixed |
| text-app#27 | medium | Home page metadata and no-script text, after the last two states certi | Text for the fully certified phase still says “counted so far” and “called” | fixed |
| text-app#28 | medium | / (map caption, dot map, map note, scorecard) | “Votes counted so far” on the home page though every race is called | fixed |
| text-app#29 | medium | every page, footer | Site footer credits the projection’s sources on pages that show 2026 results | fixed |
| text-app#30 | medium | /electoral-college | Electoral College introduction: AI phrasing, jargon and a link that explains nothing | fixed |
| text-app#31 | medium | /senate, /circuits | Senate and circuits pages: loaded words and small errors | fixed |
| text-app#32 | medium | / and /sandbox scenario buttons and tooltips; /methodology#sandbox-vie | Party presets and scenarios use named politicians and overstate the German model | fixed |
| text-app#33 | low | Sandbox buttons, tooltips, comparison table, projection chart | Method and glossary descriptions: jargon and vague wording | fixed |
| text-app#34 | low | /sandbox | Sandbox controls: missing words, arrows and slang | fixed |
| text-app#35 | low | state panels, e.g. /sandbox?state=wa, /retrospective?year=2022&state=n | State panel: 2024 and uncontested notes read badly or say “this cycle” about past years | fixed |
| text-app#36 | low | every seat bar on hover; /, /retrospective, /sandbox | Tooltips show doubled parentheses: “D: 250 ((57%))” | fixed |
| text-app#37 | low | /, polling chart and map (screen readers) | Polling chart text: wrong average description, stale map label, endless loading | fixed |
| text-app#38 | low | / with results_2026.json blocked, and briefly while loading | If the results file fails to load, the home page says results “replace it as they come in” | fixed |
| text-app#39 | low | page metadata, 404, error states | Metadata, no-script text, 404 page and error messages: leftovers | fixed |
| text-pipeline#0 | high | /state/vt (all devices), /methodology#limitations, Vermont panel on th | Vermont 2024 is described as having no Republican opponent, but the Clerk's report lists one with 104,451 votes | fixed |
| text-pipeline#1 | high | /state/ma, /state/tx, /state/ca, /state/al, /state/fl, /state/il, /sta | 2024 uncontested races are missing from 12 state pages, and the dagger footnote is wrong for the 2024 rows that have one | fixed |
| text-pipeline#2 | high | /retrospectives; same text in the "Why is 2016 such an outlier?" box o | /retrospectives: the 2016 explanation contradicts the site's own numbers and the court record, and reads as partisan | fixed |
| text-pipeline#3 | high | /retrospectives; same text on /retrospective | /retrospectives: "changes far fewer seats now" and "the last five cycles" are no longer true after 2026 | fixed |
| text-pipeline#4 | high | /llms.txt | llms.txt says all results are provisional and partial, although 48 states are certified | fixed |
| text-pipeline#5 | medium | /llms.txt and /state/xx | llms.txt gives the freeze date as Nov 3; every state page says Nov 2 | fixed |
| text-pipeline#6 | medium | /state/xx, closing note | All 50 state pages print a raw ISO date in a sentence | fixed |
| text-pipeline#7 | medium | /state/ca, /state/fl, /state/ma, /state/nj, /state/pa, /state/wi | The 2026 row never shows the uncontested-race dagger | fixed |
| text-pipeline#8 | medium | /state/xx for the 48 certified states | Certified vote totals on state pages have no source link | fixed |
| text-pipeline#9 | medium | /retrospectives search snippet and social previews | /retrospectives description says the 2016 map "cost Democrats about 20 seats" | fixed |
| text-pipeline#10 | medium | /llms.txt | llms.txt has stale tense and tab names, and omits the 2026 sources | fixed |
| text-pipeline#11 | medium | /og-card.png, shown when the homepage is shared | Home share card can be read as Republicans gaining 10 seats in 2026 | fixed |
| text-pipeline#12 | medium | /state/ak; first-choice note also applies to /state/me | Alaska's 2026 row shows R 85.7% with no note that 45% of the vote went to other candidates | fixed |
| text-pipeline#13 | low | /state/la and the Louisiana panel | Louisiana note: one runoff for two districts, and seats described as winners | fixed |
| text-pipeline#14 | low | /state/ak, /state/de, /state/nd, /state/sd, /state/vt, /state/wy | Awkward wording for the six one-seat states | fixed |
| text-pipeline#15 | low | any unknown URL | 404 page shows a code placeholder to readers | fixed |
| text-pipeline#16 | low | /data/retrospectives.json, /data/house_composition.json | Source title and internal references in the published JSON files | fixed |
| text-pipeline#17 | low | /sitemap.xml | Sitemap still says 52 pages change daily | fixed |
| contradictions#0 | high | /methodology#methods, /about (FAQ and FAQ JSON-LD); all devices | Formula choice is said to move “1–3 seats per state”; it moves 0 or 1 | fixed |
| contradictions#1 | medium | /methodology, /about | 55/45 in 12 seats is 7-5 under both formulas: replacement examples | fixed |
| contradictions#2 | high | /methodology#methods, /about | Third-party thresholds of 25% and 17% are D’Hondt’s, not the site’s | fixed |
| contradictions#3 | high | /rankings (boards 2 and 3 and the All 50 table) | Rankings use the final projection against the 2024 House without saying so, and contradict the state pages | fixed |
| contradictions#4 | high | /rankings#most-one-sided | “Most one-sided delegations” is in the present tense but describes the House elected in 2024 | fixed |
| contradictions#5 | low | /rankings | Rankings top-10 lists cut off tied states silently | fixed |
| contradictions#6 | high | /retrospective?year=2016 (Download CSV/JSON); /sandbox | Past-cycle and Sandbox downloads are labelled as the projection | fixed |
| contradictions#7 | high | /methodology#the-math | “California … the marginal seats gained are small” is false | fixed |
| contradictions#8 | high | /retrospective?year=2016, /retrospectives | 2016 explainer: “a dozen states … near-even statewide vote” is contradicted by the site’s data | fixed |
| contradictions#9 | high | /retrospective, /retrospectives (body and meta description), /methodol | Text says the national gap is now small; 2026 has a 10-seat gap | fixed |
| contradictions#10 | medium | /methodology#the-reveal | “Nearly every state with more than ~5 seats has a significantly distorted delegation today” is false | fixed |
| contradictions#11 | medium | /methodology#polling-uncertainty, projection meta basis | 2024 margin is called two-party, but R+2.51 is a share of all votes | site text fixed; note in a baseline file needs owner approval |
| contradictions#12 | high | /methodology#api, / | Methodology sends readers to download and Embed buttons the home page does not have | fixed |
| contradictions#13 | medium | /methodology#ballot-variants, /methodology#sandbox-view, /about, /llms | Polling-average toggle and “Current view” are described but no longer on the home page | fixed |
| contradictions#14 | medium | /about | The 48-hour banner and “Last updated” footer cannot appear any more | fixed |
| contradictions#15 | medium | /electoral-college | Electoral College count and year dots ignore the selected formula | fixed |
| contradictions#16 | medium | /sandbox (district size slider), /methodology#methods | “2 approaches today’s single-member map” and “bigger districts → more proportional” do not hold in the model | fixed |
| contradictions#17 | medium | /methodology#methods, /sandbox | Comparison table cannot show “which reform is most or least proportional” | fixed |
| contradictions#18 | medium | /about, /methodology#methods | MMP-50 is described as a midpoint, but it equals Pure PR in this model | fixed |
| contradictions#19 | medium | /methodology#house-size, /about | House expansion claims are stronger than the site’s own numbers | fixed |
| contradictions#20 | medium | /methodology#polling-uncertainty | Polling-error section does not say 2026 fell outside its band | fixed |
| contradictions#21 | medium | /circuits | “The 9th (the entire West)” contradicts the page’s own map | fixed |
| contradictions#22 | low | /circuits, /about | 1st Circuit is called the smallest although the table shows a smaller D.C. Circuit; ratio rounded two ways | fixed |
| contradictions#23 | medium | /methodology#limitations | “~10 states with active Senate races” is wrong | fixed |
| contradictions#24 | medium | /embed/national?view=results, /, /methodology#embeds | 2026 results embeds and home footer credit only 2024 and polling sources; results view undocumented | fixed |
| contradictions#25 | medium | /, embeds, state pages, /methodology, /llms.txt | Freeze date is Nov 2 in some places and Nov 3 in others | fixed |
| contradictions#26 | low | /llms.txt | llms.txt: “all results are provisional”, no 2026 source, regenerated daily | fixed |
| contradictions#27 | low | /methodology if meta.json fails to load | Fallback numbers disagree with the published ones | fixed |
| contradictions#28 | low | /methodology#sandbox-view, tooltips | Small label mismatches in Methodology and glossary | fixed |

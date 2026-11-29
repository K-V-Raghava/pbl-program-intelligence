# PBL Program Intelligence

A review and reporting tool for a Project-Based Learning (PBL) program. It loads three months of school survey data and three grants' finance and evidence files, then gives program leads:

- a monthly review dashboard with filters, risk status and a ranked follow-up list (`/`)
- a one-page brief for the review meeting, with Markdown, CSV and print export (`/review`)
- a grant report section built from checked facts, with sources for every figure (`/grants`)
- recommended next actions with owner, priority, due date and status (`/actions`)
- the results of every ingestion check (`/data-quality`)

All metrics, risk bands and rankings are computed in code. AI is optional and only writes prose from facts the code has already computed. With AI off, every page works.

All data in this repository is synthetic and for assessment use only.

## Setup

Requires Node 20.9 or later (developed on Node 26).

```bash
npm install
npm run ingest   # validate the CSVs, run the checks, build data/pbl.db
npm run dev      # http://localhost:3000
```

Other scripts:

```bash
npm test             # 118 unit tests
npm run typecheck
npm run lint
npm run build
npm run smoke -- http://localhost:3000   # request every page from a running server
```

`npm run ingest` can be re-run at any time. It replaces the source tables in one transaction and keeps action statuses. If any file's header doesn't match the expected survey layout, it stops and changes nothing.

Configuration lives in `.env.local` (see `.env.example`). Every variable is optional.

## What the data showed, and what the app does about it

I audited every file before designing anything. These findings drove most of the decisions below.

| Finding | Evidence | Response |
|---|---|---|
| The grant performance file can be rebuilt from the school files | All 9 rows match exactly when school data is filtered to each grant's 4 districts | The app recomputes grant figures and shows the file's figures only as a reconciliation check |
| Averaging school rates gives wrong answers | District AA, Sep 2025: mean of school attendance rates 62.9% (Behind), pooled rate 30.1% (Critical) | Counts are summed first and divided once. A test pins this case |
| Teachers' "which class / which subject" answers don't match their attendance numbers | 939 of 2,119 schools that ran PBL in September reported attendance in classes or subjects they didn't list | Grade and subject filters use the attendance figures, not the declared answers. The mismatch is logged as a data-quality item |
| Most areas are tiny | 395 blocks, median 4 schools, 82 with a single school | Ranking weights by size, and areas under 5 schools are listed separately instead of topping every "worst" list |
| The shipped "Risk status" column only measures attendance | 181 of 211 "Critical" schools in September didn't run PBL at all | Participation and attendance are separate indicators |
| Two shipped report drafts contradict themselves | BB and CC, Sep 2025: "Status: Behind. Core indicators are on track." Attendance is 65.8% and 63.6% (Behind) | The claim checker rejects both. The drafts are never reused |
| One draft figure is rounded twice | BB, Aug 2025 says 84.5%; 405 of 479 schools is 84.55%, which rounds to 84.6% | Reported as a warning, not an error |
| The finance file doesn't add up | 4 of 45 cumulative values differ from the running sum of monthly spend; reported rates are up to 1.1pp off; Grant AA's monthly spend sums to 340 units but its cumulative columns say 341 | Cumulative spend is recomputed from monthly figures |
| Every finance row says "Within plan" | At grant close (30 Sep) utilisation is 80.0%, 81.1% and 79.4% | Utilisation is compared with time elapsed, and the note is flagged as contradicted |
| No grant has any evidence for July | Evidence index | Reports say "no evidence assets are linked" instead of implying some |
| Most of September's attendance gain came from reach, not session quality | Attendance rose 8.5pp. Attendance inside schools that ran PBL rose 2.0pp | The dashboard splits the change into those two parts |

## Architecture

```
data/raw/          source CSVs (as shipped)
public/evidence/   evidence images, served at /evidence/images/...
scripts/ingest.ts  CLI: parse → validate → check → load → reconcile
src/
  config/          every threshold and tuning constant, in one file
  ingest/          CSV parsing (Zod), cross-field and cross-month checks
  domain/          pure functions: metrics, risk, priority, review, summary,
                   finance, grant fact sheet, narrative template, claim checker, actions
  db/              Drizzle schema and client (SQLite / libSQL)
  server/          data loading, action storage, server functions, AI provider
  app/             Next.js pages (App Router)
  components/      UI components
tests/             Vitest unit tests against the real shipped data
drizzle/           SQL migrations
```

The stack is Next.js 16 (App Router), TypeScript in strict mode, Tailwind, Drizzle ORM on SQLite through libSQL, Zod and Vitest.

The domain layer does no I/O. Pages load normalized records once per ingest run and pass them to domain functions. That keeps every number testable without a database, and it is why the live-review changes below are one-line edits.

At this size (6,900 school-months) aggregating in memory takes a few milliseconds. At larger scale the same contract (additive counts in, ratios out) would come from `GROUP BY` queries over `session_cells` or a materialized monthly table.

### Data model

| Table | Grain | Notes |
|---|---|---|
| `schools` | school | code, name, district, block. Blocks are keyed by full label because block numbers repeat in all 38 districts |
| `school_months` | school × month | ran PBL, evidence submitted, declared classes/subjects, the file's derived columns (kept for verification), source file and row |
| `session_cells` | school × month × grade × subject | enrolled, attended. Grade and subject filters work on this table |
| `grants`, `grant_districts` | grant | profile and covered districts |
| `budget_line_months` | grant × month × budget line | approved, monthly spend, and the file's cumulative figures |
| `grant_month_reports`, `milestones` | grant × month | report status, due date, reported figures, milestones parsed from text, the shipped draft |
| `evidence_assets` | asset | linked by grant and month; district or grant-wide |
| `ingest_runs`, `data_quality_issues` | run, issue | file hashes, row counts, and every check result |
| `actions` | action | generated recommendations; people edit only the status |
| `report_snapshots` | saved report | the fact sheet, text, provider and claim-check result for each saved grant section |

## How the metrics are calculated

| Metric | Definition |
|---|---|
| Participation | schools that ran PBL ÷ schools reporting |
| Evidence submission | schools that submitted evidence ÷ schools reporting. Also shown ÷ schools that ran PBL |
| Attendance | student-sessions attended ÷ possible student-sessions. Possible = enrolment × subjects (Science and Math). Schools that didn't run PBL count as zero |
| Attendance where PBL ran | the same ratio for schools that ran PBL only |
| Change from last month | same filter, previous month. Shown in percentage points for rates. July has no comparison |

Attendance is shown as attended out of possible sessions (for example 4,87,336 of 8,04,284) because the raw attended count is larger than enrolment and reads as an error otherwise.

With no filter, these definitions reproduce every school's shipped attendance rate and every grant's reported figures exactly.

## Risk and priority logic

Thresholds are in `src/config/thresholds.ts`:

| Band | Rate |
|---|---|
| On Track | 75% and above |
| Behind | 60% to under 75% |
| At Risk | 35% to under 60% |
| Critical | under 35% |

Rates are compared unrounded, with inclusive lower bounds, so 75.0% is On Track and 74.99% is Behind. An area with no schools is "No data", never Critical.

An area's status is the band of its weakest indicator. The grant file uses the same rule (it matches all 9 rows). Each status comes with a generated reason, the distance to the next band, and the change from last month.

The follow-up ranking scores each area as:

```
students enrolled × Σ max(0, 75% − indicator) × 1.5 if any indicator fell ≥ 2pp
```

This puts large areas that are failing on several indicators and getting worse at the top. In September the top block is District M Block 009 (below target on all three indicators and falling), then District S Block 007 (23 schools at 29% attendance). Sorting by raw percentage would instead list six one-school blocks at 0%.

## Grant reporting and AI

The pipeline is `computed facts → fact sheet → writer → claim checker → page`.

The **fact sheet** (`src/domain/factsheet.ts`) gives every statement an ID, display value and source: recomputed performance, change from last month, status, attendance per covered district, recomputed finance, milestones, due date, and linked evidence. Evidence is linked if it belongs to the grant, is dated within the grant period up to the selected month, and comes from a covered district or is grant-wide.

There are two writers:

- **Template** (default). Deterministic. Every number it prints is a fact's display string, so it passes the claim checker by construction.
- **AI** (optional). Set `AI_NARRATIVE_ENABLED=true` and provide Anthropic credentials. `src/server/llm-provider.ts` sends the fact sheet, never raw CSV rows or the shipped drafts, to `claude-opus-5-5` with a Zod schema for structured output. Each sentence must list the fact IDs it uses and say whether it states a fact or interprets one. The request enables server-side refusal fallbacks. Responses are cached by fact-sheet hash.

The **claim checker** (`src/domain/narrative/validate.ts`) treats all text as untrusted, including the drafts shipped in the source files. It rejects:

- numbers that don't match a cited fact (allowing for the file's 4-decimal rounding)
- "rose" next to a fall, or "fell" next to a rise
- status words that contradict the risk engine, including "core indicators are on track"
- "needs attention on X" when X is on target
- improvement language with nothing to compare against
- districts, blocks, grants, donors or evidence IDs that don't belong to this grant
- dates that match no date fact
- figures with no citation

If the AI output fails any check, or the call fails, the page shows the template and the reason.

On the grant page, the Template / AI switch picks the writer. The AI option stays disabled unless the server has `AI_NARRATIVE_ENABLED=true`. "Save version" rebuilds the section on the server and stores the facts, text, writer and check result in `report_snapshots`. The page marks interpretation separately from facts, footnotes every sentence, and lists sources. The draft shipped in the source file is checked and shown separately so the difference is visible.

## Recommended actions

`src/domain/actions.ts` turns the month's findings into at most 5 actions. The rules are, in order:

1. Visit the top-ranked block (P1)
2. Revise grant reports marked "Needs revision" (P1, due by the earliest report due date)
3. Explain unspent budget for grants closing this month (P2)
4. Check attendance entries under 20% at schools that ran PBL (P2)
5. Collect evidence from schools that ran PBL without it (P1 while evidence is below target, else P2)
6. Confirm why schools stopped running PBL (P2)
7. Visit the second-ranked block (P2)
8. Review the weakest class and subject pair (P3)

Owners are roles (Block Coordinator, M&E Lead, Program Manager). Due dates are counted from an assumed review on the 5th of the following month: P1 +7 days, P2 +14, P3 +21. Action IDs are stable (`month:rule:scope`), so a saved status survives regeneration.

## Assumptions

- The survey's derived columns define attendance as attended ÷ (2 × enrolment). The app keeps that definition so its numbers reconcile with the grant file.
- Grade and subject slices use attendance cells. A school is in a grade slice if it has students in that grade.
- Grant budgets are planned to be spent evenly over the grant period. The real phasing plan isn't in the data.
- Budget figures are "units", not currency.
- "Months to date" means the months present in the data, starting July 2025.
- The review meeting happens on the 5th of the following month.

## Limitations

- No sign-in. Anyone who can reach the app can change action statuses. Server functions validate their inputs, but production needs authentication and roles.
- The AI writer is tested with a stand-in client. It has not been run against the live API in this repository.
- No deployed demo yet. A hosted deployment needs a libSQL database such as Turso, because the actions and snapshots tables are written at runtime.
- The data covers three months, so trends are three points.
- The 7 schools with attendance under 20% are flagged, not excluded. Their figures still count toward totals.

## Production notes

- **Database.** The libSQL driver works unchanged against Turso. Moving to Postgres means swapping the Drizzle dialect and regenerating migrations; the domain layer doesn't change.
- **Ingestion.** Files are hashed and every run is recorded. A reworded survey question fails the whole file. In production, ingestion would run from an upload or a scheduled job and alert when error-level checks fail.
- **Security.** Credentials stay server-side. Text from the CSVs reaches the model only as data inside the fact sheet, and the model's output can't reach the page without passing the claim checker. Evidence paths are validated so they can't leave the evidence folder.
- **Scale.** Move aggregation into SQL or a materialized monthly table once school-months reach the hundreds of thousands.
- **Audit.** Saved grant sections store the exact facts, text, writer and check result.

## Live review notes

- To change a threshold, edit `src/config/thresholds.ts` (for example `onTrack: 0.8`). The badges, explanations, chart gridlines, rankings and report text all follow, and the boundary tests in `tests/risk.test.ts` show what moved.
- To add a metric, add a ratio to `kpis()` in `src/domain/metrics.ts`, then a tile on the page.
- AI off is the default. Every page, figure and status works without it.
- Open `/grants?grant=GRANT_BB_2025&month=2025-09` to see the claim checker reject the shipped draft.

## Future improvements

- Sign-in with roles, so block coordinators see and update only their own actions.
- A block-level narrative on the review brief, with its own facts panel.
- Run the AI writer against an evaluation set of fact sheets, and track how often it passes the claim checker.
- End-to-end browser tests for the filter, export and status flows.
- Upload new monthly files from the UI, with a preview of check results before loading.

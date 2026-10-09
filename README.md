# Prism — analytics and reporting for people who aren't analysts

Prism is a self-serve BI tool: drop in a spreadsheet or connect a live source,
get useful charts immediately, refine them by dragging fields or asking in
plain English, and collect them into reports you can share with a link.

Built by Terry Teng as a product-management portfolio piece. React + Vite on
Vercel; the demo ships with fictional sample data.

## The problem

Tableau and Looker are built for analysts. The people who most often need a
chart (a founder before a board update, a PM checking a launch, a marketer
comparing channels) have a CSV and ten minutes. They get stuck at three points:

1. **The blank canvas.** Empty shelves with no hint of which chart is worth making.
2. **Vocabulary.** Dimensions, measures and aggregations are analyst terms.
3. **The last mile.** A chart that lives in a tool nobody else has a login to isn't shared.

## What Prism does about it

| Problem | Product response |
|---|---|
| Blank canvas | Every new dataset opens on **six suggested charts** chosen from its schema: a headline total, a trend, the best breakdown, and a split over time. One click starts from any of them. |
| Vocabulary | **Ask in plain English.** "Top 5 regions by revenue in the last 90 days" fills the shelves. The shelves stay visible so people learn the model as they go. |
| Picking a chart | **Auto chart type**: dates give a line or area, a few categories give columns, more categories give horizontal bars, no dimension gives a big number, two measures give a scatter. Overridable in one menu. |
| Last mile | **Reports** with one date range, notes and text blocks; **share links** that open without a login; **post to Slack or Discord**; print to PDF. |

## Key product decisions

- **Rows never leave the browser for Ask.** Only field names, types and three example values go to the model. That's enough to write a chart spec, and it's the difference between "I can use this on customer data" and "I can't".
- **The AI's answer is validated, not trusted.** Every field Claude names is checked against the schema and every aggregation against the field's type before it reaches the UI. A hallucinated column is dropped instead of crashing the chart (`api/ask.js`, covered by tests).
- **Share links are snapshots.** A shared report carries each chart's aggregated rows, not the dataset. Viewers need no access to the source, and the link keeps showing what the author saw, which matters when a number goes into a board deck.
- **Colour follows the entity, not its rank.** Filtering a chart never repaints the series that remain, so "Pro is orange" stays true across every view. Beyond 8 series the tail folds into "Other" rather than generating a ninth colour no one can tell apart.
- **Horizontal bars by default for categories.** Category labels stay readable at any card width. This is the same default Tableau's Show Me makes.
- **Honest "Other" rows.** Top-N with an "Other" bucket appears only when the measure can be summed. Averaging the tail would show a number that means nothing.

## Features

**Data:** CSV, TSV, Excel (.xlsx), JSON (nested fields flattened), paste-from-spreadsheet, any JSON or CSV URL, and a one-click connector to [Burnrate](../burnrate-finance). Types are inferred (number, date, category, text) and you can override them. Up to 200,000 rows per dataset, stored in the browser (IndexedDB).

**Explore:**
- Drag-and-drop shelves (columns, values, colour, filters).
- Aggregations: sum, average, count, count distinct, min, max, median.
- Date grain from day to year, plus sort and top-N.
- Filters: value lists, date ranges, last N days, numeric comparisons, text match.
- Data-table view of any chart and CSV download.
- Plain-language takeaways ("Sep ’26 is up 34% vs Aug ’26").

**Reports:**
- Half- and full-width tiles; reorder and duplicate.
- Editable titles and notes, plus markdown text blocks.
- One report-wide date range.
- Share link, Slack/Discord post and print/PDF.

**Accessibility:** colour-blind-validated palette in light and dark mode, legends on every multi-series chart, status colours never reused for data, keyboard-reachable controls, no horizontal scroll at phone width.

## Run it

```bash
npm install
cp .env.example .env.local
npm run dev        # http://localhost:5173 — loads two sample datasets
npm test           # 16 tests: chart engine + Ask validator
```

## Deploy (Vercel)

| Variable | Enables |
|---|---|
| `ANTHROPIC_API_KEY` | Ask in plain English. `ASK_PER_MINUTE` caps questions per visitor (default 10) so a public demo's bill stays bounded. |
| Upstash Redis (Vercel → Storage → Marketplace) | Permanent share links. Without it, links last until the function restarts. |
| `WEBHOOK_URL` | Post to channel. Accepts a Slack or Discord webhook; the format is detected from the URL. |
| `VITE_FINANCE_URL` | Pre-fills the Burnrate connector. |

Server endpoints accept requests only from the app's own pages and are rate-limited per IP. A share link can only be overwritten by the browser that created it.

## Code map

```
src/lib/engine.js            schema inference, filters, date buckets, aggregation, chart picker, suggestions
src/lib/sources.js           file / paste / URL / Burnrate loaders, sample data
src/lib/store.jsx            datasets + reports (IndexedDB via db.js)
src/components/ChartView.jsx renders any spec or shared snapshot
src/pages/                   Explore, Reports (+ shared view), Data
api/ask.js                   question → validated chart spec
api/reports.js               share-link snapshots
api/notify.js                Slack / Discord
```

## What I'd do next

- **Measure time to first chart** (dataset added → first chart saved to a report) as the activation metric, and track what share of charts start from a suggestion versus Ask versus manual shelves.
- Calculated fields (`revenue / seats`), currently the most common reason to leave the tool and go back to a spreadsheet.
- Scheduled report refresh and delivery to a channel each Monday.

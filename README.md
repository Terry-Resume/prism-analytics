# Analytics

**Live: [terry-resume.github.io/prism-analytics](https://terry-resume.github.io/prism-analytics/)**

Self-serve charts and reports for people who are not analysts. Built by Terry Teng as a product management portfolio piece. All data is fictional.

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
| Vocabulary | **Labeled shelves** for rows, values, color and filters, with plain-language takeaways beside each chart. |
| Picking a chart | **Auto chart type**: dates give a line or area, a few categories give columns, more categories give horizontal bars, no dimension gives a big number, two measures give a scatter. Overridable in one menu. |
| Last mile | **Reports** with one date range, notes and text blocks; print to PDF. |

## Key product decisions

- **Shared reports are snapshots.** One carries each chart's aggregated rows, not the dataset. It keeps showing what the author saw, which matters when a number goes into a board deck. On this demo a shared report opens only in the browser that made it.
- **Colour follows the entity, not its rank.** Filtering a chart never repaints the series that remain, so "Pro is orange" stays true across every view. Beyond 8 series the tail folds into "Other" rather than generating a ninth colour no one can tell apart.
- **Horizontal bars by default for categories.** Category labels stay readable at any card width. This is the same default Tableau's Show Me makes.
- **Honest "Other" rows.** Top-N with an "Other" bucket appears only when the measure can be summed. Averaging the tail would show a number that means nothing.

## What it shares

- Reads live data from five other apps: tickets, spending, people, posts and action items
- Charts update when another app changes the data

## How the apps share data

This is one of twelve apps for Lantern Row Games, a fictional studio. They are all published under one address, so they share storage in the visitor’s browser. `studio/` answers `fetch('/api/…')` calls from that storage and tells every open tab when something changes. There is no server and no sign-in. Each visitor has their own copy of the data, and “Reset sample data” in the app menu restores the original.

Every repository carries the same `studio/` folder, so a change to it needs copying to the other eleven.

The other apps: [Projects](https://terry-resume.github.io/PM-Tool/), [Calendar](https://terry-resume.github.io/Calendar-Scheduler/), [Documents](https://terry-resume.github.io/Document-Repo/), [People](https://terry-resume.github.io/HR-Tool/), [Assistant](https://terry-resume.github.io/Executive-Assistant/), [Job search](https://terry-resume.github.io/Job-Agent/), [Video](https://terry-resume.github.io/Video-Editor/), [Social](https://terry-resume.github.io/Social-Media-Dash/), [Finance](https://terry-resume.github.io/burnrate-finance/), [AI quality](https://terry-resume.github.io/PRD/), [Legal](https://terry-resume.github.io/Legal-Agent/).

## Run it

```bash
npm install
npm run dev
npm test
npm run build
```

Run on its own, an app works with its own copy of the sample data. Pushing to `main` publishes the site through GitHub Actions.

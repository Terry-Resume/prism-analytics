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

## What I left out

- SQL. People who need SQL already have tools for it.
- Live database connections. Data comes from CSV files and the other apps.

## How I'd measure it

- Time from opening a dataset to a first saved chart.
- Share of charts started from a suggestion.
- Reports shared or printed per week.

## What it shares

- Reads live data from five other apps: tickets, spending, people, posts and action items
- Charts update when another app changes the data

## How the apps share data

This is one of twelve apps for Lantern Row Games, a fictional studio. They are all published under one address, so they share storage in the visitor’s browser. `studio/` answers `fetch('/api/…')` calls from that storage and tells every open tab when something changes. There is no server and no sign-in. Each visitor has their own copy of the data, and “Reset sample data” in the app menu restores the original.

Every repository carries the same `studio/` folder, so a change to it needs copying to the other eleven.

The twelve apps, with the repository each one lives in:

| App | Repository | What it does |
| --- | --- | --- |
| [Projects](https://terry-resume.github.io/PM-Tool/) | `PM-Tool` | Roadmap, Gantt, sprints, burndown and project health |
| [Calendar](https://terry-resume.github.io/Calendar-Scheduler/) | `Calendar-Scheduler` | Meetings, availability and time-zone-aware booking |
| [Documents](https://terry-resume.github.io/Document-Repo/) | `Document-Repo` | Design docs, policies and templates with a naming rule |
| [People](https://terry-resume.github.io/HR-Tool/) | `HR-Tool` | Roster, hiring, onboarding, agreements and compliance |
| [Assistant](https://terry-resume.github.io/Executive-Assistant/) | `Executive-Assistant` | Action items, and follow-ups pulled from meeting notes |
| [Job search](https://terry-resume.github.io/Job-Agent/) | `Job-Agent` | The candidate side of hiring: openings scored against a profile |
| [Video](https://terry-resume.github.io/Video-Editor/) | `Video-Editor` | Edit plans, clips and captions from a transcript |
| [Social](https://terry-resume.github.io/Social-Media-Dash/) | `Social-Media-Dash` | Content pipeline, schedule and reach |
| [Finance](https://terry-resume.github.io/burnrate-finance/) | `burnrate-finance` | Burn, runway, budget against actual, and what-if runway |
| **Analytics** (this app) | `prism-analytics` | Self-serve charts and reports |
| [AI quality](https://terry-resume.github.io/PRD/) | `PRD` | Tests and a ship gate for AI features |
| [Legal](https://terry-resume.github.io/Legal-Agent/) | `Legal-Agent` | A wording checklist for studio agreements |

Open any app and choose **How these apps connect** in the top bar for a three-step tour.

## Run it

```bash
npm install
npm run dev
npm test
npm run build
```

Run on its own, an app works with its own copy of the sample data. Pushing to `main` publishes the site through GitHub Actions.

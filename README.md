# Dynamo Beirs – Official Website

The website of **Dynamo Beirs**, a Belgian football club based in Beerse: fixtures, results, player statistics and season archives.

Live: [https://dynamo-beirs.github.io/](https://dynamo-beirs.github.io/)

## Tech stack

| Layer | Technology |
|---|---|
| Pages | HTML, CSS and JavaScript (ES modules), no framework and nothing to install |
| Charts | [GSAP](https://gsap.com/) with Draggable and MotionPathPlugin (archive page only) |
| Data | Google Sheets, published as CSV and read with PapaParse |
| Fonts and icons | Poppins and a Font Awesome selection, served from `fonts/` |
| Analytics | Google Analytics 4 |
| Hosting | GitHub Pages, from the `master` branch |

## Pages

| Page | File |
|---|---|
| Home | `index.html` |
| Players | `html/players.html` |
| Statistics | `html/statistics.html` |
| Matches | `html/matches.html` |
| Archive | `html/archive.html` |
| Search | `html/search.html` |
| Not found | `404.html` |

## Folders

| Folder | Contents |
|---|---|
| `css/` | Styles per layer: `base`, `core`, `layout`, `components`, `pages`. `css/bundles/` is generated |
| `html/layout/` | Header and footer. The header is copied into every page by the build script |
| `html/components/modals/` | The match, player and statistics windows |
| `js/pages/` | One script per page |
| `js/components/`, `js/core/`, `js/layout/` | Shared parts: cards, tables, dropdowns, windows, animations, keyboard support |
| `js/services/` | Fetching and reading the sheets, and the list of seasons |
| `data/` | Copy of the sheets, made automatically |
| `agenda.ics` | Calendar with the matches since 2026-2027 to subscribe to, made automatically |
| `scripts/` | Build, snapshot and sheet check (details at the top of each file) |
| `tests/` | Automatic tests |
| `docs/` | Guides (Dutch) |

## Making a change

You need [Node.js](https://nodejs.org/) 22 or newer.

View the site on your own computer, at http://localhost:8000:

```bash
python3 -m http.server 8000
```

After changing CSS, JavaScript or the header, update the generated files:

```bash
node scripts/build.mjs
```

Run the tests:

```bash
node --test tests/*.test.mjs
```

Never edit `css/bundles/` or the header inside a page: the build script overwrites them.

## Data

All matches and statistics come from the club's Google Sheets. A change in the sheet needs no change here.

- **Fast first visit:** the site shows the copy in `data/` first and then checks Google for newer data (`js/services/fetch-csv.js`). A returning visitor sees that copy too, when it was renewed since the last visit.
- **Finding the data:** tables are found by their titles, not by their position (`js/services/sheet-layout.js`). Adding or moving columns is fine; renaming a title is not.
- **New season:** add one line to `js/services/seasons.js`. Step-by-step guide in Dutch: [docs/nieuw-seizoen.md](docs/nieuw-seizoen.md).
- **Managing the site:** weekly tasks, problems and handing over, in Dutch: [docs/beheer.md](docs/beheer.md).
- **Calendar:** `scripts/agenda.mjs` makes `agenda.ics` from the copy in `data/`. Calendar apps download it again by themselves.
- **Shared links:** `matches.html?wedstrijd=...` and `players.html?speler=...` open one match or player (`js/core/share.js`).
- **Birthdays:** the sheet only shows who has their birthday today. The full list stays private, see `scripts/verjaardagen.gs`.

## Automation (GitHub Actions)

| Workflow | When | What |
|---|---|---|
| Tests | Every pull request | Runs the tests and checks that the generated files are up to date |
| Build | Every change on `master` | Updates the generated files |
| Snapshot | After a change in the sheet ([docs/snel-vernieuwen.md](docs/snel-vernieuwen.md)), after every build, and on a schedule (every few hours) | Updates `data/` and `agenda.ics`, and reports mistakes in the sheets in the issue "Controle van de sheets" |

---

*© 2026 Dynamo Beirs – All rights reserved.*

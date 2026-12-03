# Data sources

Data snapshot and seed files were prepared on 2026-12-03.

## Puzzles

- Source: [Lichess open database](https://database.lichess.org/), `lichess_db_puzzle.csv.zst`.
- License: Creative Commons CC0 1.0.
- The seed is a balanced 3,000-row sample from the source, filtered by rating deviation (at most 100), popularity (at least 90), plays (at least 1,000), rating (400–2,800), and the listed tactical themes. `scripts/build-puzzle-sample.mjs` streams the compressed input and writes `db/seed/puzzles.csv`.
- The original compressed dump is intentionally kept outside version control under `data/raw/`.

## Openings

- Source: [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings), source files `a.tsv` through `e.tsv`.
- License: CC0 / public domain, as stated by the source repository.
- The snapshot contains 3,865 rows from all five source files. `scripts/build-openings-seed.mjs` imports every source row. PGN is retained verbatim; UCI moves and EPD positions are derived by replaying the source PGN with `chess.js`.

## Achievements and news

- `db/seed/achievements.json` contains 15 application achievements authored for this project.
- `db/seed/news.json` contains three application release notes authored for this project.
- These application-authored records are not presented as third-party open-source data.

## Loading

1. Apply `db/schema.sql` to the PostgreSQL database.
2. Set `DATABASE_URL` in the environment.
3. If the Lichess dump is not already available locally, download it to `data/raw/lichess_db_puzzle.csv.zst`.
4. Run `node scripts/build-puzzle-sample.mjs data/raw/lichess_db_puzzle.csv.zst`.
5. Run `node scripts/build-openings-seed.mjs`.
6. Run `node scripts/seed.mjs`.

`scripts/seed.mjs` only reads the connection string from `DATABASE_URL` and inserts rows in batches of 500 with `ON CONFLICT DO NOTHING`.

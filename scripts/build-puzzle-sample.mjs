#!/usr/bin/env node
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, rename } from "node:fs/promises";
import { createInterface } from "node:readline";
import { spawn } from "node:child_process";
import { dirname, resolve } from "node:path";
import { once } from "node:events";

const INPUT = process.argv[2];
const TARGET = 3000;
const POOL_SIZE = 100;
const RATING_POOL_SIZE = 400;
const THEMES = [
  "mate",
  "fork",
  "pin",
  "skewer",
  "discoveredAttack",
  "sacrifice",
  "endgame",
  "opening",
  "middlegame",
  "hangingPiece",
];
const RATINGS = Array.from({ length: 13 }, (_, index) => 400 + index * 200);
let randomState = 0x5eed1234;
const HEADER = [
  "id", "fen", "moves", "rating", "themes", "popularity", "nb_plays",
  "game_url", "opening_tags", "source", "created_by", "is_active", "created_at",
];

function parseCsvLine(line) {
  const cells = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    if (quoted) {
      if (character === '"' && line[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
      } else {
        cell += character;
      }
    } else if (character === '"' && cell.length === 0) {
      quoted = true;
    } else if (character === ",") {
      cells.push(cell);
      cell = "";
    } else {
      cell += character;
    }
  }
  if (quoted) throw new Error("Malformed quoted CSV field.");
  cells.push(cell);
  return cells;
}

function csvCell(value) {
  const text = String(value ?? "");
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function ratingIndex(rating) {
  if (rating < 400 || rating > 2800) return -1;
  return (Math.round(rating / 200) * 200 - 400) / 200;
}

async function openDecompressedStream(path) {
  const { createZstdDecompress } = await import("node:zlib");
  if (typeof createZstdDecompress === "function") {
    const source = createReadStream(path);
    const decoder = createZstdDecompress();
    source.once("error", (error) => decoder.destroy(error));
    source.pipe(decoder);
    return { stream: decoder, close: async () => undefined };
  }

  const process = spawn("zstd", ["-dc", "--", path], { stdio: ["ignore", "pipe", "inherit"] });
  const closed = new Promise((resolve) => {
    process.once("close", resolve);
  });
  process.once("error", (error) => process.stdout.destroy(error));
  return {
    stream: process.stdout,
    close: async () => {
      const code = await closed;
      if (code !== 0) throw new Error(`zstd exited with status ${code}.`);
    },
  };
}

function addToReservoir(pool, seenCount, value, limit) {
  const nextCount = seenCount + 1;
  if (pool.length < limit) {
    pool.push(value);
  } else {
    randomState = (Math.imul(randomState, 1664525) + 1013904223) >>> 0;
    const index = Math.floor((randomState / 0x1_0000_0000) * nextCount);
    if (index < limit) pool[index] = value;
  }
  return nextCount;
}

async function main() {
  if (!INPUT) {
    throw new Error("Usage: node scripts/build-puzzle-sample.mjs <path-to-lichess_db_puzzle.csv.zst>");
  }
  const inputPath = resolve(INPUT);
  const outputPath = resolve("db/seed/puzzles.csv");
  await mkdir(dirname(outputPath), { recursive: true });

  const buckets = new Map();
  const bucketCounts = new Map();
  const ratingPools = RATINGS.map(() => []);
  const ratingCounts = RATINGS.map(() => 0);
  const globalPool = [];
  let eligibleCount = 0;
  let headerSeen = false;
  let rowCount = 0;
  const decoded = await openDecompressedStream(inputPath);
  const lines = createInterface({ input: decoded.stream, crlfDelay: Infinity });

  try {
    for await (const line of lines) {
      if (!headerSeen) {
        headerSeen = true;
        if (!line.startsWith("PuzzleId,FEN,Moves,Rating,RatingDeviation,Popularity,NbPlays,Themes,GameUrl,OpeningTags")) {
          throw new Error("Unexpected Lichess puzzle CSV header.");
        }
        continue;
      }
      if (!line) continue;
      rowCount += 1;
      const fields = parseCsvLine(line);
      if (fields.length < 10) throw new Error(`Malformed puzzle CSV row ${rowCount + 1}.`);
      const [
        id, fen, moves, ratingText, deviationText, popularityText, playsText,
        themesText, gameUrl, openingTagsText,
      ] = fields;
      const rating = Number(ratingText);
      const deviation = Number(deviationText);
      const popularity = Number(popularityText);
      const nbPlays = Number(playsText);
      if (
        !id ||
        !Number.isInteger(rating) ||
        !Number.isInteger(deviation) ||
        !Number.isInteger(popularity) ||
        !Number.isInteger(nbPlays) ||
        deviation > 100 ||
        popularity < 90 ||
        nbPlays < 1000
      ) {
        continue;
      }
      const ratingBin = ratingIndex(rating);
      if (ratingBin < 0) continue;
      const tags = themesText.split(/\s+/).filter(Boolean);
      const matchedThemes = THEMES.filter((theme) => tags.includes(theme));
      if (!matchedThemes.length) continue;

      const puzzle = {
        id,
        fen,
        moves,
        rating,
        themes: tags.join(" "),
        popularity,
        nbPlays,
        gameUrl,
        openingTags: openingTagsText.split(/\s+/).filter(Boolean).join(" "),
      };
      eligibleCount += 1;
      addToReservoir(globalPool, eligibleCount - 1, puzzle, TARGET);
      ratingCounts[ratingBin] = addToReservoir(
        ratingPools[ratingBin],
        ratingCounts[ratingBin],
        puzzle,
        RATING_POOL_SIZE,
      );
      for (const theme of matchedThemes) {
        const key = `${ratingBin}:${theme}`;
        const pool = buckets.get(key) ?? [];
        const count = bucketCounts.get(key) ?? 0;
        bucketCounts.set(key, addToReservoir(pool, count, puzzle, POOL_SIZE));
        buckets.set(key, pool);
      }
    }
    await decoded.close();
  } catch (error) {
    lines.close();
    throw error;
  }

  if (!headerSeen) throw new Error("Input file did not contain a CSV header.");
  const selected = new Map();
  for (let ratingBin = 0; ratingBin < RATINGS.length; ratingBin += 1) {
    const targetForRating = Math.floor(TARGET / RATINGS.length) +
      (ratingBin < TARGET % RATINGS.length ? 1 : 0);
    const selectedForRating = new Map();
    const themeOffsets = new Map();
    let ratingOffset = 0;
    while (selectedForRating.size < targetForRating) {
      let added = false;
      for (const theme of THEMES) {
        const key = `${ratingBin}:${theme}`;
        const pool = buckets.get(key) ?? [];
        let offset = themeOffsets.get(key) ?? 0;
        while (offset < pool.length) {
          const puzzle = pool[offset];
          offset += 1;
          themeOffsets.set(key, offset);
          if (!selectedForRating.has(puzzle.id)) {
            selectedForRating.set(puzzle.id, puzzle);
            added = true;
            break;
          }
        }
        if (selectedForRating.size >= targetForRating) break;
      }
      if (selectedForRating.size >= targetForRating) break;
      if (added) continue;

      const pool = ratingPools[ratingBin];
      while (ratingOffset < pool.length && selectedForRating.size < targetForRating) {
        const puzzle = pool[ratingOffset];
        ratingOffset += 1;
        if (!selectedForRating.has(puzzle.id)) {
          selectedForRating.set(puzzle.id, puzzle);
          added = true;
        }
      }
      if (!added) break;
    }
    for (const [id, puzzle] of selectedForRating) selected.set(id, puzzle);
  }
  for (const puzzle of globalPool) {
    if (selected.size >= TARGET) break;
    if (!selected.has(puzzle.id)) selected.set(puzzle.id, puzzle);
  }
  if (selected.size < TARGET) {
    throw new Error(`Only ${selected.size} unique puzzles met the filters; ${TARGET} are required.`);
  }

  const temporaryPath = `${outputPath}.${process.pid}.tmp`;
  const output = createWriteStream(temporaryPath, { encoding: "utf8" });
  output.write(`${HEADER.join(",")}\n`);
  const rows = [...selected.values()].sort((first, second) => first.rating - second.rating || first.id.localeCompare(second.id));
  for (const puzzle of rows) {
    const row = [
      puzzle.id, puzzle.fen, puzzle.moves, puzzle.rating, puzzle.themes,
      puzzle.popularity, puzzle.nbPlays, puzzle.gameUrl, puzzle.openingTags,
      "lichess", "", "true", "",
    ];
    output.write(`${row.map(csvCell).join(",")}\n`);
  }
  const finished = once(output, "finish");
  output.end();
  await finished;
  await rename(temporaryPath, outputPath);
  console.log(`Wrote ${rows.length} puzzles from ${rowCount.toLocaleString()} rows (${eligibleCount.toLocaleString()} eligible) to ${outputPath}.`);
}

main().catch(async (error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});

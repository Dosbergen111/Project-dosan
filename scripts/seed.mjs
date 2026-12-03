#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import pg from "pg";

const { Pool } = pg;
const BATCH_SIZE = 500;
const SEED_DIR = resolve("db/seed");

function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (quoted) {
      if (character === '"' && text[index + 1] === '"') {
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
      row.push(cell);
      cell = "";
    } else if (character === "\n") {
      row.push(cell.replace(/\r$/, ""));
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += character;
    }
  }
  if (quoted) throw new Error("Malformed quoted CSV field.");
  if (cell.length || row.length) {
    row.push(cell.replace(/\r$/, ""));
    rows.push(row);
  }
  return rows;
}

async function readCsv(name) {
  const text = await readFile(resolve(SEED_DIR, name), "utf8");
  const [header, ...rows] = parseCsv(text);
  if (!header || rows.some((row) => row.length !== header.length)) {
    throw new Error(`${name} contains rows with inconsistent columns.`);
  }
  return rows;
}

async function readJson(name) {
  return JSON.parse(await readFile(resolve(SEED_DIR, name), "utf8"));
}

async function insertRows(client, { table, columns, rows, values }) {
  for (let start = 0; start < rows.length; start += BATCH_SIZE) {
    const batch = rows.slice(start, start + BATCH_SIZE);
    const parameters = [];
    const tuples = batch.map((row) => {
      const rowValues = values(row);
      const placeholders = rowValues.map((value) => {
        parameters.push(value);
        const index = parameters.length;
        return index;
      });
      return `(${placeholders.map((index) => `$${index}`).join(", ")})`;
    });
    await client.query(
      `INSERT INTO ${table} (${columns.join(", ")})
       VALUES ${tuples.join(", ")}
       ON CONFLICT DO NOTHING`,
      parameters,
    );
  }
}

async function main() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL must be set.");
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  let client;
  let transactionStarted = false;
  try {
    client = await pool.connect();
    const puzzles = await readCsv("puzzles.csv");
    const openings = await readCsv("openings.csv");
    const achievements = await readJson("achievements.json");
    const news = await readJson("news.json");
    await client.query("BEGIN");
    transactionStarted = true;
    await insertRows(client, {
      table: "puzzles",
      columns: [
        "id", "fen", "moves", "rating", "themes", "popularity", "nb_plays",
        "game_url", "opening_tags", "source", "created_by", "is_active", "created_at",
      ],
      rows: puzzles,
      values: (row) => [
        row[0], row[1], row[2], Number(row[3]), row[4].split(/\s+/).filter(Boolean),
        Number(row[5]), Number(row[6]), row[7] || null,
        row[8].split(/\s+/).filter(Boolean), row[9], row[10] ? Number(row[10]) : null,
        row[11] === "true", row[12] || null,
      ],
    });
    await insertRows(client, {
      table: "openings",
      columns: ["id", "eco", "name", "pgn", "uci", "epd"],
      rows: openings,
      values: (row) => row,
    });
    await insertRows(client, {
      table: "achievements",
      columns: ["code", "title", "description", "icon", "goal"],
      rows: achievements,
      values: (row) => [row.code, row.title, row.description, row.icon, row.goal],
    });
    await insertRows(client, {
      table: "news",
      columns: ["id", "title", "body", "author_id", "published_at", "is_published"],
      rows: news,
      values: (row) => [
        row.id, row.title, row.body, row.author_id, row.published_at, row.is_published,
      ],
    });
    await client.query("COMMIT");
    transactionStarted = false;
    console.log(`Seeded ${puzzles.length} puzzles, ${openings.length} openings, ${achievements.length} achievements, and ${news.length} news items.`);
  } catch (error) {
    if (client && transactionStarted) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("Seed rollback failed:", rollbackError);
      }
    }
    throw error;
  } finally {
    client?.release();
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});

#!/usr/bin/env node
import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, rename } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { once } from "node:events";
import { Chess } from "chess.js";

const BASE_URL = "https://raw.githubusercontent.com/lichess-org/chess-openings/master";
const FILES = ["a.tsv", "b.tsv", "c.tsv", "d.tsv", "e.tsv"];
const OUTPUT_PATH = resolve("db/seed/openings.csv");

function csvCell(value) {
  const text = String(value ?? "");
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

async function main() {
  const rows = [];
  for (const file of FILES) {
    const response = await fetch(`${BASE_URL}/${file}`);
    if (!response.ok) throw new Error(`Could not download ${file}: HTTP ${response.status}.`);
    const contents = await response.text();
    const lines = contents.trimEnd().split(/\r?\n/);
    if (lines.shift() !== "eco\tname\tpgn") throw new Error(`Unexpected columns in ${file}.`);

    for (const line of lines) {
      if (!line) continue;
      const [eco, name, pgn] = line.split("\t");
      if (!/^[A-E][0-9]{2}$/.test(eco ?? "") || !name || !pgn) {
        throw new Error(`Malformed opening row in ${file}.`);
      }
      const chess = new Chess();
      chess.loadPgn(pgn);
      const moves = chess.history({ verbose: true });
      const uci = moves.map((move) => `${move.from}${move.to}${move.promotion ?? ""}`).join(" ");
      const epd = chess.fen().split(" ").slice(0, 4).join(" ");
      const id = createHash("sha1").update(`${eco}\0${name}\0${pgn}`).digest("hex");
      rows.push([id, eco, name, pgn, uci, epd]);
    }
  }

  await mkdir(dirname(OUTPUT_PATH), { recursive: true });
  const temporaryPath = `${OUTPUT_PATH}.${process.pid}.tmp`;
  const output = createWriteStream(temporaryPath, { encoding: "utf8" });
  output.write("id,eco,name,pgn,uci,epd\n");
  for (const row of rows) output.write(`${row.map(csvCell).join(",")}\n`);
  output.end();
  await once(output, "finish");
  await rename(temporaryPath, OUTPUT_PATH);
  console.log(`Wrote ${rows.length} openings from ${FILES.join(", ")} to ${OUTPUT_PATH}.`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});

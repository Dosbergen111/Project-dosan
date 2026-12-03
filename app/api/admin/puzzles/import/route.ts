import { requirePuzzleModerator } from "@/lib/auth";
import { pool } from "@/lib/db";
import { parseCsv } from "@/lib/puzzle-csv";
import { writePuzzleAudit } from "@/lib/puzzle-admin";
import { isPuzzleTheme, validatePuzzleMoves } from "@/lib/puzzles";
import type { PoolClient } from "pg";

type ImportItem = {
  line: number;
  id: string;
  fen: string;
  moves: string;
  rating: number;
  themes: string[];
};
type ImportError = { line: number; message: string };

export async function POST(request: Request) {
  const staff = await requirePuzzleModerator();
  if (staff instanceof Response) return staff;
  let body: unknown;
  try {
    const contentLength = Number(request.headers.get("content-length") ?? 0);
    if (contentLength > 2_000_000) {
      return Response.json({ error: "Размер запроса превышает допустимый предел." }, { status: 413 });
    }
    const text = await request.text();
    if (Buffer.byteLength(text, "utf8") > 2_000_000) {
      return Response.json({ error: "Размер запроса превышает допустимый предел." }, { status: 413 });
    }
    body = JSON.parse(text) as unknown;
  } catch {
    return Response.json({ error: "Некорректный JSON." }, { status: 400 });
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return Response.json({ error: "Ожидается CSV-файл." }, { status: 400 });
  }
  const data = body as Record<string, unknown>;
  const csvText = data.csvText;
  const dryRun = data.dryRun;
  if (typeof csvText !== "string" || typeof dryRun !== "boolean") {
    return Response.json({ error: "CSV должен быть текстом до 1 МБ." }, { status: 400 });
  }
  if (Buffer.byteLength(csvText, "utf8") > 1_000_000) {
    return Response.json({ error: "CSV не должен превышать 1 МБ." }, { status: 413 });
  }
  const parsed = parseCsv(csvText);
  if (!parsed.records) return Response.json({ error: parsed.error }, { status: 400 });
  if (parsed.records.length < 2) return Response.json({ error: "CSV не содержит строк задач." }, { status: 400 });

  const headers = parsed.records[0].values.map((value) => value.trim());
  const required = ["PuzzleId", "FEN", "Moves", "Rating", "Themes"];
  if (required.some((header) => !headers.includes(header)) || new Set(headers).size !== headers.length) {
    return Response.json({ error: "Нужны уникальные колонки PuzzleId,FEN,Moves,Rating,Themes." }, { status: 400 });
  }
  const indexes = required.map((header) => headers.indexOf(header));
  const records = parsed.records.slice(1);
  if (records.length > 10_000) return Response.json({ error: "В одном файле допускается не более 10 000 задач." }, { status: 413 });

  const errors: ImportError[] = [];
  const items: ImportItem[] = [];
  const ids = new Set<string>();
  const positions = new Set<string>();
  for (const record of records) {
    if (record.values.length !== headers.length) {
      errors.push({ line: record.line, message: "Число значений не совпадает с заголовком." });
      continue;
    }
    const [rawId, rawFen, rawMoves, rawRating, rawThemes] = indexes.map((index) => record.values[index].trim());
    const id = rawId;
    const fen = rawFen;
    const moves = rawMoves.replace(/\s+/g, " ");
    const rating = Number(rawRating);
    const themes = rawThemes ? [...new Set(rawThemes.split(/\s+/))] : [];
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) {
      errors.push({ line: record.line, message: "Некорректный PuzzleId." });
      continue;
    }
    if (!Number.isSafeInteger(rating) || rating < 100 || rating > 4000) {
      errors.push({ line: record.line, message: "Rating должен быть целым числом от 100 до 4000." });
      continue;
    }
    if (themes.length > 30 || !themes.every(isPuzzleTheme)) {
      errors.push({ line: record.line, message: "Themes содержит недопустимое значение." });
      continue;
    }
    const moveError = validatePuzzleMoves(fen, moves);
    if (moveError) {
      errors.push({ line: record.line, message: moveError });
      continue;
    }
    const key = `${fen}\u0000${moves}`;
    if (ids.has(id)) {
      errors.push({ line: record.line, message: "PuzzleId повторяется в файле." });
      continue;
    }
    if (positions.has(key)) {
      errors.push({ line: record.line, message: "FEN и решение повторяются в файле." });
      continue;
    }
    ids.add(id);
    positions.add(key);
    items.push({ line: record.line, id, fen, moves, rating, themes });
  }

  if (!items.length) {
    if (dryRun) return Response.json({ dryRun, valid: 0, inserted: 0, errors });
  }

  let client: PoolClient | undefined;
  try {
    client = await pool.connect();
    await client.query("BEGIN");
    const existing = items.length
      ? await client.query<{ id: string; fen: string; moves: string }>(
          `SELECT puzzle.id, puzzle.fen, puzzle.moves
           FROM puzzles puzzle
           JOIN unnest($1::text[], $2::text[], $3::text[]) AS incoming(id, fen, moves)
             ON puzzle.id = incoming.id OR (puzzle.fen = incoming.fen AND puzzle.moves = incoming.moves)`,
          [items.map((item) => item.id), items.map((item) => item.fen), items.map((item) => item.moves)],
        )
      : { rows: [] };
    const existingIds = new Set(existing.rows.map((row) => row.id));
    const existingPositions = new Set(existing.rows.map((row) => `${row.fen}\u0000${row.moves}`));
    const candidates = items.filter((item) => {
      const duplicateId = existingIds.has(item.id);
      const duplicatePosition = existingPositions.has(`${item.fen}\u0000${item.moves}`);
      if (duplicateId || duplicatePosition) {
        errors.push({
          line: item.line,
          message: duplicateId ? "PuzzleId уже существует в базе." : "FEN и решение уже существуют в базе.",
        });
        return false;
      }
      return true;
    });

    let inserted = 0;
    if (!dryRun && candidates.length) {
      const result = await client.query(
        `INSERT INTO puzzles (id, fen, moves, rating, themes, source, created_by)
         SELECT incoming.id, incoming.fen, incoming.moves, incoming.rating, incoming.themes, 'admin', $2
         FROM jsonb_to_recordset($1::jsonb)
           AS incoming(id text, fen text, moves text, rating integer, themes text[])
         ON CONFLICT DO NOTHING RETURNING id`,
        [
          JSON.stringify(candidates.map(({ id, fen, moves, rating, themes }) => ({ id, fen, moves, rating, themes }))),
          staff.userId,
        ],
      );
      inserted = result.rowCount ?? 0;
      if (inserted !== candidates.length) {
        const insertedIds = new Set(result.rows.map((row: { id: string }) => row.id));
        for (const item of candidates) {
          if (!insertedIds.has(item.id)) errors.push({ line: item.line, message: "Задача конфликтует с записью, добавленной параллельно." });
        }
      }
    }
    await writePuzzleAudit(
      client,
      staff.userId,
      dryRun ? "puzzle.import.preview" : "puzzle.import",
      "puzzle",
      null,
      { rows: records.length, valid: candidates.length, inserted, errors: errors.length },
    );
    await client.query("COMMIT");
    return Response.json({ dryRun, valid: candidates.length, inserted, errors });
  } catch (error) {
    if (client) {
      try { await client.query("ROLLBACK"); } catch (rollbackError) {
        console.error("Puzzle import rollback failed:", rollbackError);
      }
    }
    console.error("Admin puzzle CSV import failed:", error);
    return Response.json({ error: "Не удалось обработать CSV." }, { status: 500 });
  } finally {
    client?.release();
  }
}

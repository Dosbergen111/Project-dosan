import { Pool } from "pg";

const PAGE_SIZE = 500;
const INSERT_BATCH_SIZE = 100;
const tables = [
  { name: "users", orderBy: ["id"], hasSequence: true },
  { name: "globalchat", orderBy: ["id"], hasSequence: true },
  { name: "gamehistory", orderBy: ["id"], hasSequence: true },
  { name: "daily_matches", orderBy: ["user_id", "match_date"], hasSequence: false },
];

function quoteIdentifier(identifier) {
  return `"${identifier.replaceAll('"', '""')}"`;
}

function poolOptions(connectionString) {
  const { hostname } = new URL(connectionString);
  const isLocalhost =
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "::1" ||
    hostname === "[::1]";

  return {
    connectionString,
    max: 3,
    ssl: isLocalhost ? false : { rejectUnauthorized: false },
  };
}

async function copyTable(sourceClient, targetClient, table) {
  const tableName = quoteIdentifier(table.name);
  const orderBy = table.orderBy.map(quoteIdentifier).join(", ");
  let offset = 0;
  let copied = 0;

  while (true) {
    const page = await sourceClient.query(
      `SELECT * FROM ${tableName} ORDER BY ${orderBy} LIMIT $1 OFFSET $2`,
      [PAGE_SIZE, offset],
    );
    if (page.rows.length === 0) break;

    const columns = page.fields.map((field) => field.name);
    const columnList = columns.map(quoteIdentifier).join(", ");

    for (let start = 0; start < page.rows.length; start += INSERT_BATCH_SIZE) {
      const batch = page.rows.slice(start, start + INSERT_BATCH_SIZE);
      const values = [];
      const valueRows = batch.map((row) => {
        const placeholders = columns.map((column) => {
          values.push(row[column]);
          return `$${values.length}`;
        });
        return `(${placeholders.join(", ")})`;
      });

      const result = await targetClient.query(
        `INSERT INTO ${tableName} (${columnList}) VALUES ${valueRows.join(", ")}`,
        values,
      );
      copied += result.rowCount ?? 0;
    }

    offset += page.rows.length;
  }

  return copied;
}

async function migrate() {
  const oldDatabaseUrl = process.env.OLD_DATABASE_URL;
  const databaseUrl = process.env.DATABASE_URL;
  if (!oldDatabaseUrl || !databaseUrl) {
    console.error("Set both OLD_DATABASE_URL and DATABASE_URL in the environment.");
    process.exitCode = 1;
    return;
  }

  let sourcePool;
  let targetPool;
  let sourceClient;
  let targetClient;
  let sourceTransactionStarted = false;
  let targetTransactionStarted = false;

  try {
    sourcePool = new Pool(poolOptions(oldDatabaseUrl));
    targetPool = new Pool(poolOptions(databaseUrl));
    sourceClient = await sourcePool.connect();
    targetClient = await targetPool.connect();
    await sourceClient.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    sourceTransactionStarted = true;
    await targetClient.query("BEGIN");
    targetTransactionStarted = true;

    const counts = [];
    for (const table of tables) {
      const exists = await sourceClient.query(
        "SELECT to_regclass($1) IS NOT NULL AS present",
        [`public.${table.name}`],
      );
      const count = exists.rows[0].present
        ? await copyTable(sourceClient, targetClient, table)
        : 0;
      counts.push([table.name, count]);
    }

    for (const table of tables.filter((candidate) => candidate.hasSequence)) {
      const tableName = quoteIdentifier(table.name);
      await targetClient.query(
        `SELECT setval(
           pg_get_serial_sequence($1, 'id'),
           GREATEST(COALESCE(MAX(id), 1), 1),
           COUNT(*) > 0
         )
         FROM ${tableName}`,
        [`public.${table.name}`],
      );
    }

    await sourceClient.query("COMMIT");
    sourceTransactionStarted = false;
    await targetClient.query("COMMIT");
    targetTransactionStarted = false;
    for (const [tableName, count] of counts) {
      console.log(`${tableName}: ${count} rows copied`);
    }
  } catch {
    if (sourceTransactionStarted && sourceClient) {
      try {
        await sourceClient.query("ROLLBACK");
      } catch {
        // Keep migration errors free of database connection details.
      }
    }
    if (targetTransactionStarted && targetClient) {
      try {
        await targetClient.query("ROLLBACK");
      } catch {
        // Keep migration errors free of database connection details.
      }
    }
    console.error("Migration failed. Database credentials and connection details were not logged.");
    process.exitCode = 1;
  } finally {
    sourceClient?.release();
    targetClient?.release();
    await Promise.all([sourcePool?.end(), targetPool?.end()]);
  }
}

await migrate();

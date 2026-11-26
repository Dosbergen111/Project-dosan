import { Pool } from "pg";

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error(
    "DATABASE_URL is not configured. Set it to the Supabase Postgres connection string.",
  );
}

let databaseUrl: URL;
try {
  databaseUrl = new URL(connectionString);
} catch {
  throw new Error("DATABASE_URL must be a valid Postgres connection string.");
}
if (databaseUrl.protocol !== "postgres:" && databaseUrl.protocol !== "postgresql:") {
  throw new Error("DATABASE_URL must be a valid Postgres connection string.");
}
const isLocalhost =
  databaseUrl.hostname === "localhost" ||
  databaseUrl.hostname === "127.0.0.1" ||
  databaseUrl.hostname === "::1" ||
  databaseUrl.hostname === "[::1]";
const globalForPg = globalThis as typeof globalThis & { postgresPool?: Pool };

export const pool =
  globalForPg.postgresPool ??
  new Pool({
    connectionString,
    max: 3,
    ssl: isLocalhost ? false : { rejectUnauthorized: false },
  });

if (process.env.NODE_ENV !== "production") {
  globalForPg.postgresPool = pool;
}

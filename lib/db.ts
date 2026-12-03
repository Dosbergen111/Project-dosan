import { Pool } from "pg";

const globalForPg = globalThis as typeof globalThis & { postgresPool?: Pool };

function createPool(): Pool {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not configured.");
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
  const sslMode = databaseUrl.searchParams.get("sslmode")?.toLowerCase();
  const useSsl = !isLocalhost && sslMode !== "disable";
  return new Pool({
    connectionString,
    max: 3,
    ssl: useSsl ? { rejectUnauthorized: false } : false,
  });
}

let poolInstance = globalForPg.postgresPool;

function getPool(): Pool {
  if (!poolInstance) {
    poolInstance = createPool();
    if (process.env.NODE_ENV !== "production") {
      globalForPg.postgresPool = poolInstance;
    }
  }
  return poolInstance;
}

export const pool = new Proxy<Pool>(Object.create(Pool.prototype), {
  get(_target, property) {
    const instance = getPool();
    const value = Reflect.get(instance, property, instance) as unknown;
    return typeof value === "function" ? value.bind(instance) : value;
  },
});

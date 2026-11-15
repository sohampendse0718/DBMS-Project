import "server-only";
import { Pool, types } from "pg";

// Return TIMESTAMP / DATE as plain strings (campus local time, no timezone shifting)
types.setTypeParser(1114, (v) => v);
types.setTypeParser(1082, (v) => v);
// NUMERIC and BIGINT (COUNT / SUM results) as JS numbers
types.setTypeParser(1700, (v) => parseFloat(v));
types.setTypeParser(20, (v) => parseInt(v, 10));

function connectionString() {
  const raw = process.env.DATABASE_URL;
  if (!raw) throw new Error("DATABASE_URL is not set. Copy .env.example to .env.local and fill it in.");
  const url = new URL(raw);
  url.searchParams.delete("sslmode"); // SSL is configured below
  return url.toString();
}

const g = globalThis as unknown as { __canteenPool?: Pool };

function getPool() {
  if (!g.__canteenPool) {
    g.__canteenPool = new Pool({
      connectionString: connectionString(),
      ssl: /localhost|127\.0\.0\.1/.test(process.env.DATABASE_URL ?? "") ? false : { rejectUnauthorized: false },
      // Serverless (Vercel) runs many short-lived instances: keep each one to a single connection
      max: Number(process.env.DB_POOL_MAX) || (process.env.VERCEL ? 1 : 5),
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 10_000,
    });
  }
  return g.__canteenPool;
}

export async function sql<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  const res = await getPool().query(text, params);
  return res.rows as T[];
}

export async function sqlOne<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T | null> {
  const rows = await sql<T>(text, params);
  return rows[0] ?? null;
}

/** Run several statements in one transaction (all or nothing). */
export async function tx<T>(fn: (q: <R = Record<string, unknown>>(text: string, params?: unknown[]) => Promise<R[]>) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const out = await fn(async (text, params = []) => (await client.query(text, params)).rows);
    await client.query("COMMIT");
    return out;
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

/** Turn a Postgres error into a message that is safe to show to users. */
export function dbMessage(e: unknown): string {
  const err = e as { code?: string; message?: string; constraint?: string };
  switch (err.code) {
    case "P0001": // RAISE EXCEPTION from our triggers / functions
      return err.message ?? "Request rejected.";
    case "23505":
      return err.constraint?.includes("email")
        ? "That email is already registered."
        : err.constraint?.includes("category_name")
          ? "A category with that name already exists."
          : "That value already exists.";
    case "23503":
      return "This record is used by other records (orders or menu items) and cannot be deleted.";
    case "23514":
      if (err.constraint?.includes("quantity")) return "Quantity must be between 1 and 10.";
      if (err.constraint?.includes("price")) return "Price must be greater than 0.";
      if (err.constraint?.includes("completed_paid")) return "Mark the order as paid before completing it.";
      return "Invalid value.";
    case "22001":
      return "One of the values is too long.";
    default:
      console.error(e);
      return "Something went wrong. Please try again.";
  }
}

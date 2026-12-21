import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { serverEnv } from "../utils/env.server";
import { relations } from "./schema";

function createDb() {
  const sqlite = new Database(serverEnv.DATABASE_URL);
  sqlite.pragma("foreign_keys = ON");
  return drizzle({ client: sqlite, relations });
}

type DB = ReturnType<typeof createDb>;
export type { DB };

const globalForDb = globalThis as unknown as { db?: DB };

export const db = globalForDb.db || createDb();
if (process.env.NODE_ENV !== "production") globalForDb.db = db;

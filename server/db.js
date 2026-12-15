import { pool as cloudSqlPool } from '../src/db/index.ts';

export const pool = cloudSqlPool;

export async function initTables() {
  // Schema is managed via Drizzle ORM (src/db/schema.ts) and Cloud SQL UpdateSchema.
}

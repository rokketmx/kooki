import pg from "pg";
import { createDatabaseConnector } from "@aws-amplifygen3/db-js";

// Server-only connection as the table owner: row level security does NOT filter it.
// Use it only for server bookkeeping (health, rate limits), never to read users' data on their behalf.
export async function withDatabase<T>(run: (client: pg.Client) => Promise<T>): Promise<T> {
  const config = await createDatabaseConnector().pgConfig();
  const client = new pg.Client({ ...config, connectionTimeoutMillis: 5_000, query_timeout: 5_000 });
  await client.connect();
  try {
    return await run(client);
  } finally {
    await client.end();
  }
}

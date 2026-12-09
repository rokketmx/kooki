import pg from "pg";
import { createDatabaseConnector } from "@aws-amplifygen3/db-js";

// Runs a real query against the backend's Postgres (through the Amplify relay when deployed,
// the local stack under `aws amplifygen3 local run`). No tables, no user data.
export async function pingDatabase(): Promise<void> {
  const config = await createDatabaseConnector().pgConfig();
  const client = new pg.Client({ ...config, connectionTimeoutMillis: 5_000, query_timeout: 5_000 });
  await client.connect();
  try {
    await client.query("select 1");
  } finally {
    await client.end();
  }
}

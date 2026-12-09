import { withDatabase } from "./client";

// Runs a real query against the backend's Postgres (through the Amplify relay when deployed,
// the local stack under `aws amplifygen3 local run`). No tables, no user data.
export async function pingDatabase(): Promise<void> {
  await withDatabase((client) => client.query("select 1"));
}

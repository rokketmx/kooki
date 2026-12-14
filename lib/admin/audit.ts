import { withDatabase } from "@/lib/db/client";

export type AdminAction = "block" | "unblock" | "delete";

// admin_audit: who did what to which account, and when (database clock). Written BEFORE the action,
// so nothing irreversible happens without its record; finishAdminAction then adds how it ended. A row
// without an outcome is an attempt nobody knows the end of. Owner connection: the table has no grants, so nobody can write or
// erase their own record through the Data API.
export async function recordAdminAction(adminId: string, action: AdminAction, targetId: string): Promise<string> {
  return withDatabase(async (client) => {
    const { rows } = await client.query<{ id: string }>(
      "insert into public.admin_audit (admin_id, action, target_id) values ($1, $2, $3) returning id",
      [adminId, action, targetId],
    );
    return rows[0].id;
  });
}

// Only a row still without an outcome: a finished record doesn't change.
export async function finishAdminAction(id: string, outcome: "done" | "failed"): Promise<void> {
  await withDatabase((client) =>
    client.query("update public.admin_audit set outcome = $2 where id = $1 and outcome is null", [id, outcome]),
  );
}

// Admins can't block or delete each other from the panel; that stays a deliberate SQL step.
export async function isAdmin(userId: string): Promise<boolean> {
  return withDatabase(async (client) => {
    const { rowCount } = await client.query("select 1 from public.app_admins where user_id = $1", [userId]);
    return (rowCount ?? 0) > 0;
  });
}

import { withDatabase } from "@/lib/db/client";

export type AdminAction = "block" | "unblock" | "delete";

// admin_audit: who did what to which account, and when (database clock). Written BEFORE the action,
// so nothing irreversible happens without its record; a row whose action then failed is a recorded
// attempt (the log says it failed). Owner connection: the table has no grants, so nobody can write or
// erase their own record through the Data API.
export async function recordAdminAction(adminId: string, action: AdminAction, targetId: string): Promise<void> {
  await withDatabase((client) =>
    client.query("insert into public.admin_audit (admin_id, action, target_id) values ($1, $2, $3)", [
      adminId,
      action,
      targetId,
    ]),
  );
}

// Admins can't block or delete each other from the panel; that stays a deliberate SQL step.
export async function isAdmin(userId: string): Promise<boolean> {
  return withDatabase(async (client) => {
    const { rowCount } = await client.query("select 1 from public.app_admins where user_id = $1", [userId]);
    return (rowCount ?? 0) > 0;
  });
}

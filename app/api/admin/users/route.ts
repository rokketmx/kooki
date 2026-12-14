import { z } from "zod";
import { authAdmin } from "@/lib/auth/admin";
import { finishAdminAction, isAdmin, recordAdminAction } from "@/lib/admin/audit";
import { answer, crossSite, readJson, requireUser } from "@/lib/http/json-request";
import { log } from "@/lib/log";
import { deleteUserPhotos } from "@/lib/photos/store";

// USER-FLOWS H: an admin finds an account by email and blocks, unblocks or deletes it (abuse, or an
// ARCO request from its owner). Answers carry the account's status, never its contents. Every change
// is recorded in admin_audit, with how it ended.
export const dynamic = "force-dynamic";

const input = z
  .strictObject({
    email: z.email().max(254).transform((email) => email.toLowerCase()),
    action: z.enum(["find", "block", "unblock", "delete"]),
    // Deleting asks for the address again, typed by the admin.
    confirm_email: z.string().max(254).optional(),
  })
  .refine((body) => body.action !== "delete" || body.confirm_email?.toLowerCase() === body.email);

type Admin = ReturnType<typeof authAdmin>;

async function findByEmail(admin: Admin, email: string) {
  const { data, error } = await admin.listUsers({ search: { field: "email", value: email, operator: "starts_with" }, limit: 100 });
  if (error) throw new Error(error.code ?? "list_failed");
  return data.users.find((user) => user.email?.toLowerCase() === email) ?? null;
}

export async function POST(request: Request): Promise<Response> {
  if (crossSite(request)) return answer(403, { error: "forbidden" });

  const user = await requireUser("admin");
  if (user instanceof Response) return user;

  // An admin is someone with a row in app_admins, read as that person (row level security).
  const me = await Promise.resolve(user.db.from("app_admins").select("user_id").maybeSingle()).catch(() => null);
  if (!me || me.error) return answer(503, { error: "unavailable" });
  if (!me.data) return answer(403, { error: "forbidden" });

  const parsed = input.safeParse(await readJson(request, 1_024));
  if (!parsed.success) return answer(400, { error: "invalid_input" });
  const { email, action } = parsed.data;

  try {
    const admin = authAdmin();
    const target = await findByEmail(admin, email);
    if (!target) return answer(404, { error: "not_found" });
    if (action === "find") {
      return answer(200, { email: target.email, banned: target.banned === true, created_at: target.createdAt ?? null });
    }
    // An admin can't lock themselves out or delete their own account from here, nor another admin's.
    if (target.id === user.userId) return answer(400, { error: "self" });
    if (await isAdmin(target.id)) return answer(400, { error: "admin" });

    // The record goes first: if it can't be written, nothing happens. A deletion removes the
    // account's photos from S3 before the account (its rows then go by cascade).
    const record = await recordAdminAction(user.userId, action, target.id);
    let outcome: "done" | "failed" = "failed";
    try {
      if (action === "delete") await deleteUserPhotos(target.id);
      const result =
        action === "block"
          ? await admin.banUser({ userId: target.id })
          : action === "unblock"
            ? await admin.unbanUser({ userId: target.id })
            : await admin.deleteUser({ userId: target.id });
      if (result.error) throw new Error(result.error.code ?? `${action}_failed`);
      outcome = "done";
    } finally {
      // The action already happened (or didn't): not being able to note it doesn't change the answer.
      await finishAdminAction(record, outcome).catch((error: unknown) => log.error("admin.audit_outcome_failed", { error, action }));
    }
    log.info(`admin.${action}`);
    return answer(200, action === "delete" ? { deleted: true } : { email: target.email, banned: action === "block" });
  } catch (error) {
    log.error("admin.users_failed", { error, action });
    return answer(503, { error: "unavailable" });
  }
}

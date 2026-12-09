import { z } from "zod";
import { answer, crossSite, foreignSite, readJson, requireUser, writeAnswer } from "@/lib/http/json-request";
import { log } from "@/lib/log";
import { changeItem, MEMORY_DOCS, type Item, type ItemDoc } from "@/lib/memory/docs";
import { DOC_SCHEMAS, itemPatch } from "@/lib/memory/schema";
import { writeDoc, type WriteResult } from "@/lib/memory/write";

// "Mi memoria": correct (PATCH) or delete (DELETE) one item of one document, as the signed-in person.
// Only the fields EDITABLE lists can change, and the whole document is validated before it's written.
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 1_024;
type Params = { params: Promise<{ doc: string; id: string }> };

const target = z.object({
  doc: z.enum(MEMORY_DOCS).exclude(["profile_rules"]),
  id: z.uuid(),
});

async function resolve(context: Params): Promise<{ doc: ItemDoc; id: string } | null> {
  const parsed = target.safeParse(await context.params);
  return parsed.success ? parsed.data : null;
}

function save(doc: ItemDoc, id: string, change: (item: Item) => Item | null) {
  return (current: Record<string, unknown> | null) => {
    const next = current && changeItem(doc, current, id, change);
    if (!next) return "missing" as const;
    const valid = DOC_SCHEMAS[doc].safeParse(next);
    return valid.success ? (valid.data as Record<string, unknown>) : ("invalid" as const);
  };
}

function failed(event: string) {
  return (error: unknown): WriteResult => {
    log.error(`${event}.write_threw`, { error });
    return "failed";
  };
}

export async function PATCH(request: Request, context: Params): Promise<Response> {
  if (crossSite(request)) return answer(403, { error: "forbidden" });
  const where = await resolve(context);
  if (!where) return answer(404, { error: "not_found" });
  const schema = itemPatch(where.doc);
  if (!schema) return answer(405, { error: "not_editable" });

  const user = await requireUser("memory.patch");
  if (user instanceof Response) return user;

  const parsed = schema.safeParse(await readJson(request, MAX_BODY_BYTES));
  if (!parsed.success) return answer(400, { error: "invalid_input" });
  const changes = Object.fromEntries(Object.entries(parsed.data.changes).filter(([, value]) => value !== undefined));

  // A field the item doesn't have stays absent (a recurring event has no date).
  const apply = (item: Item): Item => {
    const next = { ...item };
    for (const [field, value] of Object.entries(changes)) if (field in item) next[field] = value;
    return next;
  };
  const result = await writeDoc(user.db, user.userId, where.doc, save(where.doc, where.id, apply)).catch(
    failed("memory.patch"),
  );
  return writeAnswer(result, "memory.patch");
}

export async function DELETE(request: Request, context: Params): Promise<Response> {
  // No body to read, but still same-origin only.
  if (foreignSite(request)) return answer(403, { error: "forbidden" });
  const where = await resolve(context);
  if (!where) return answer(404, { error: "not_found" });

  const user = await requireUser("memory.delete");
  if (user instanceof Response) return user;

  const result = await writeDoc(user.db, user.userId, where.doc, save(where.doc, where.id, () => null)).catch(
    failed("memory.delete"),
  );
  return writeAnswer(result, "memory.delete");
}

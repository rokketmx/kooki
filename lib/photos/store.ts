import { randomUUID } from "node:crypto";
import { DeleteObjectsCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { withDatabase } from "@/lib/db/client";
import { requireEnv } from "@/lib/env";
import { PHOTO_KEEP_DAYS } from "./retention";

// The private photo bucket (ARCHITECTURE §7), reached through the kooki-photos integration's role: the
// app holds no AWS keys. Keys are photos/<uuid>.jpg, with nothing personal in them. The `photos`
// table says whose each one is; only this server code writes it.

const READ_URL_SECONDS = 300;
const DELETE_BATCH = 1000;

let client: S3Client | null = null;
function s3(): S3Client {
  client ??= new S3Client({ region: requireEnv("BUCKET_REGION"), maxAttempts: 2 });
  return client;
}

const photoKey = (id: string) => `photos/${id}.jpg`;

async function deleteObjects(ids: string[]): Promise<void> {
  const Bucket = requireEnv("BUCKET_NAME");
  for (let start = 0; start < ids.length; start += DELETE_BATCH) {
    const Objects = ids.slice(start, start + DELETE_BATCH).map((id) => ({ Key: photoKey(id) }));
    const { Errors } = await s3().send(new DeleteObjectsCommand({ Bucket, Delete: { Objects, Quiet: true } }));
    if (Errors?.length) throw new Error(`photo_delete_failed:${Errors[0].Code ?? "unknown"}`);
  }
}

// Stores a cleaned JPEG for this person and returns its key. If the row can't be written, the object
// is removed again, so the bucket never holds a photo the account deletion wouldn't find. Their rows
// older than the retention (PHOTO_KEEP_DAYS) go too, with their objects (the lifecycle should have
// taken those already).
export async function storePhoto(userId: string, bytes: Uint8Array): Promise<string> {
  const id = randomUUID();
  await s3().send(new PutObjectCommand({ Bucket: requireEnv("BUCKET_NAME"), Key: photoKey(id), Body: bytes, ContentType: "image/jpeg" }));
  try {
    await withDatabase((db) => db.query(`insert into public.photos (id, user_id) values ($1, $2)`, [id, userId]));
  } catch (error) {
    await deleteObjects([id]).catch(() => undefined);
    throw error;
  }
  await purgeOldPhotos(userId).catch(() => undefined);
  return photoKey(id);
}

// Photos older than the retention, of one person or (the daily job, lib/purge.ts) of everyone, up to
// one batch a run. Objects first, then their rows: a row is only dropped once nothing is left behind it.
// Returns how many went.
export async function purgeOldPhotos(userId?: string): Promise<number> {
  const ids = await withDatabase(async (db) => {
    const { rows } = await db.query<{ id: string }>(
      `select id from public.photos
       where created_at < now() - make_interval(days => $1) and ($2::text is null or user_id = $2)
       limit ${DELETE_BATCH}`,
      [PHOTO_KEEP_DAYS, userId ?? null],
    );
    return rows.map((row) => row.id);
  });
  if (ids.length === 0) return 0;
  await deleteObjects(ids);
  await withDatabase((db) => db.query(`delete from public.photos where id = any($1::uuid[])`, [ids]));
  return ids.length;
}

// Takes back a photo stored for a turn whose meal didn't end up saved.
export async function discardPhoto(key: string): Promise<void> {
  const id = /^photos\/([0-9a-f-]{36})\.jpg$/.exec(key)?.[1];
  if (!id) return;
  await deleteObjects([id]);
  await withDatabase((db) => db.query(`delete from public.photos where id = $1`, [id]));
}

// A short-lived link to read one photo. The caller has already checked whose it is.
export function photoUrl(id: string): Promise<string> {
  const command = new GetObjectCommand({
    Bucket: requireEnv("BUCKET_NAME"),
    Key: photoKey(id),
    ResponseContentType: "image/jpeg",
    ResponseContentDisposition: "inline",
  });
  return getSignedUrl(s3(), command, { expiresIn: READ_URL_SECONDS });
}

// Deletes every photo of an account, before the account itself (its rows then go by cascade). Throws
// if any object can't be deleted, so the caller stops instead of leaving photos nobody can reach.
export async function deleteUserPhotos(userId: string): Promise<number> {
  const ids = await withDatabase(async (db) => {
    const { rows } = await db.query<{ id: string }>(`select id from public.photos where user_id = $1`, [userId]);
    return rows.map((row) => row.id);
  });
  if (ids.length > 0) await deleteObjects(ids);
  return ids.length;
}

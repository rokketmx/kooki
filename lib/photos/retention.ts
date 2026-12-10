// How long a photo is kept (ARCHITECTURE §7): the bucket's lifecycle removes objects after this many
// days. No server code here, so "Mi memoria" in the browser can hide "Ver foto" once it's gone.
export const PHOTO_KEEP_DAYS = 30;

// The oldest a photo can be and still exist, as an ISO instant.
export function photoCutoff(now: Date): string {
  return new Date(now.getTime() - PHOTO_KEEP_DAYS * 86_400_000).toISOString();
}

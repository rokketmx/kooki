import { MAX_PHOTO_BYTES } from "@/lib/capture";

// The photo a capture brings, checked on the server (ARCHITECTURE §7). The browser already re-encodes
// it in a canvas, which drops EXIF and GPS; this is the second line for a client that skips that step.

// Base64 of MAX_PHOTO_BYTES, so an oversized body is refused before it's decoded.
export const MAX_PHOTO_BASE64 = Math.ceil(MAX_PHOTO_BYTES / 3) * 4;
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

const SOI = 0xd8;
const EOI = 0xd9;
const SOS = 0xda;
const COM = 0xfe;
// APP1–APP15 carry EXIF, GPS, XMP, ICC and maker notes; COM is free text. APP0 (JFIF) stays.
const isMetadata = (marker: number) => (marker >= 0xe1 && marker <= 0xef) || marker === COM;
const standalone = (marker: number) => marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7);

export function decodePhoto(base64: string): Uint8Array | null {
  if (base64.length > MAX_PHOTO_BASE64 || base64.length % 4 !== 0 || !BASE64.test(base64)) return null;
  return new Uint8Array(Buffer.from(base64, "base64"));
}

// The same JPEG without its metadata segments, or null when it isn't a well-formed JPEG of at most
// MAX_PHOTO_BYTES. Every segment is checked, also between and after scans (a progressive JPEG has
// several), so no EXIF or GPS can hide behind the image data. It must end right after its EOI.
export function cleanJpeg(bytes: Uint8Array): Uint8Array | null {
  const n = bytes.length;
  if (n < 4 || n > MAX_PHOTO_BYTES || bytes[0] !== 0xff || bytes[1] !== SOI) return null;
  const parts: Uint8Array[] = [bytes.subarray(0, 2)];
  let scanned = false;
  let i = 2;
  while (i < n) {
    if (bytes[i] !== 0xff) return null;
    // Fill bytes (extra 0xFF) may come before a marker.
    while (i + 1 < n && bytes[i + 1] === 0xff) i++;
    if (i + 1 >= n) return null;
    const marker = bytes[i + 1];
    if (marker === EOI) {
      if (!scanned || i + 2 !== n) return null;
      parts.push(bytes.subarray(i, n));
      return concat(parts);
    }
    if (standalone(marker)) {
      parts.push(bytes.subarray(i, i + 2));
      i += 2;
      continue;
    }
    if (i + 4 > n) return null;
    const length = (bytes[i + 2] << 8) | bytes[i + 3];
    if (length < 2 || i + 2 + length > n) return null;
    if (!isMetadata(marker)) parts.push(bytes.subarray(i, i + 2 + length));
    i += 2 + length;
    if (marker !== SOS) continue;
    // Entropy-coded data runs to the next marker: inside it, FF 00 and the restart markers FF D0–D7
    // are data, and extra FFs are fill.
    scanned = true;
    const data = i;
    while (i < n) {
      if (bytes[i] === 0xff && i + 1 < n) {
        const next = bytes[i + 1];
        if (next === 0x00 || (next >= 0xd0 && next <= 0xd7)) {
          i += 2;
          continue;
        }
        if (next !== 0xff) break;
      }
      i++;
    }
    parts.push(bytes.subarray(data, i));
  }
  return null;
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

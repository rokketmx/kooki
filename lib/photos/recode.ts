import { MAX_PHOTO_BYTES } from "@/lib/capture";

// In the browser: the photo is drawn into a canvas and saved again as a JPEG (ARCHITECTURE §7). That
// drops EXIF and GPS, keeps the camera's orientation, and makes it small enough for the model and for
// a phone on 4G: 800 px on the long side, quality 0.75, lower only if it still weighs over 1 MB.

const MAX_SIDE = 800;
const QUALITIES = [0.75, 0.6, 0.45];

function toBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

// The photo as a base64 JPEG for POST /api/turn, or null when the browser can't read it.
export async function recodePhoto(file: File): Promise<{ base64: string; url: string } | null> {
  if (!file.type.startsWith("image/")) return null;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return null;
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  for (const quality of QUALITIES) {
    const blob = await toBlob(canvas, quality);
    if (blob && blob.size <= MAX_PHOTO_BYTES) {
      return { base64: toBase64(new Uint8Array(await blob.arrayBuffer())), url: URL.createObjectURL(blob) };
    }
  }
  return null;
}

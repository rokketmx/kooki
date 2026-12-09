import { describe, expect, it } from "vitest";
import { MAX_PHOTO_BYTES } from "@/lib/capture";
import { cleanJpeg, decodePhoto } from "./jpeg";

const segment = (marker: number, body: number[]) => [0xff, marker, 0x00, body.length + 2, ...body];
const APP0 = segment(0xe0, [0x4a, 0x46, 0x49, 0x46, 0x00]); // "JFIF\0"
const EXIF = segment(0xe1, [0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0x47, 0x50, 0x53]); // "Exif\0\0GPS"
const COMMENT = segment(0xfe, [0x68, 0x69]);
const DQT = segment(0xdb, [0x00, 0x01, 0x02]);
const SCAN = [...segment(0xda, [0x01, 0x01, 0x00]), 0x12, 0x34, 0xff, 0x00, 0x56];
const EOI = [0xff, 0xd9];
const jpeg = (...parts: number[][]) => new Uint8Array([0xff, 0xd8, ...parts.flat()]);

describe("cleanJpeg", () => {
  it("drops EXIF and comment segments and keeps the image data", () => {
    const cleaned = cleanJpeg(jpeg(APP0, EXIF, COMMENT, DQT, SCAN, EOI));
    expect(cleaned).toEqual(jpeg(APP0, DQT, SCAN, EOI));
  });

  it("drops metadata hidden after the scan, and keeps every scan of a progressive JPEG", () => {
    const cleaned = cleanJpeg(jpeg(APP0, DQT, SCAN, EXIF, SCAN, COMMENT, EOI));
    expect(cleaned).toEqual(jpeg(APP0, DQT, SCAN, SCAN, EOI));
  });

  it("keeps a JPEG without metadata as it is", () => {
    const plain = jpeg(APP0, DQT, SCAN, EOI);
    expect(cleanJpeg(plain)).toEqual(plain);
  });

  it.each([
    ["a PNG", new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
    ["a JPEG cut short", jpeg(APP0, DQT).slice(0, -1)],
    ["a JPEG with no scan", jpeg(APP0, DQT, EOI)],
    ["a segment longer than the file", jpeg([0xff, 0xe1, 0x40, 0x00], SCAN, EOI)],
    ["garbage between segments", jpeg(APP0, [0x00], SCAN, EOI)],
    ["bytes after the end", jpeg(APP0, DQT, SCAN, EOI, [0x00])],
    ["a second image glued after the end", jpeg(APP0, DQT, SCAN, EOI, [0xff, 0xd8], SCAN, EOI)],
  ])("refuses %s", (_case, bytes) => {
    expect(cleanJpeg(bytes)).toBeNull();
  });

  it("refuses more than 1 MB", () => {
    const big = new Uint8Array(MAX_PHOTO_BYTES + 1);
    big.set(jpeg(APP0, DQT, SCAN));
    big.set(EOI, big.length - 2);
    expect(cleanJpeg(big)).toBeNull();
  });
});

describe("decodePhoto", () => {
  it("decodes base64 and refuses anything else", () => {
    expect(decodePhoto(Buffer.from([1, 2, 3]).toString("base64"))).toEqual(new Uint8Array([1, 2, 3]));
    expect(decodePhoto("not base64!")).toBeNull();
    expect(decodePhoto("abc")).toBeNull();
  });
});

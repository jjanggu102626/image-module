import { readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import sharp from "sharp";
import { expect, it } from "vitest";

import {
  normalizeOcrResponse,
  normalizeVisionResponse,
  removePrivateImage,
  resizeAndSaveImage,
} from "@/lib/inspection";

it("accepts a complete normalized vision result", () => {
  expect(
    normalizeVisionResponse({
      verdict: "defective",
      confidence: 91,
      summary: "Leak found",
      anomalies: [
        {
          type: "leak",
          severity: "high",
          location: "valve",
          evidence: "wet surface",
        },
      ],
      ocrEvidence: ["P-201"],
    }).verdict,
  ).toBe("defective");
});

it("rejects confidence outside 0 through 100", () => {
  expect(() =>
    normalizeVisionResponse({
      verdict: "normal",
      confidence: 101,
      summary: "x",
      anomalies: [],
      ocrEvidence: [],
    }),
  ).toThrow();
});

it("normalizes a complete OCR result", () => {
  expect(
    normalizeOcrResponse({
      extractedText: ["P-201"],
      readings: ["70 PSI"],
      unreadableAreas: ["lower label"],
    }),
  ).toEqual({
    extractedText: ["P-201"],
    readings: ["70 PSI"],
    unreadableAreas: ["lower label"],
  });
});

it("allows inspection to continue when the OCR API returns a different response shape", () => {
  expect(normalizeOcrResponse({ data: [{ text: "P-201" }] })).toEqual({
    extractedText: [],
    readings: [],
    unreadableAreas: [],
  });
});

it("rejects an anomaly with an unsupported severity", () => {
  expect(() =>
    normalizeVisionResponse({
      verdict: "defective",
      confidence: 91,
      summary: "Leak found",
      anomalies: [
        {
          type: "leak",
          severity: "urgent",
          location: "valve",
          evidence: "wet surface",
        },
      ],
      ocrEvidence: ["P-201"],
    }),
  ).toThrow();
});

it("stores a JPEG with its longest edge no greater than 640 pixels", async () => {
  const uploadDirectory = path.join(tmpdir(), `inspection-test-${crypto.randomUUID()}`);
  const previousUploadDirectory = process.env.UPLOAD_DIR;
  process.env.UPLOAD_DIR = uploadDirectory;

  try {
    const source = await sharp({
      create: {
        width: 1_280,
        height: 960,
        channels: 3,
        background: "#cc0000",
      },
    })
      .jpeg()
      .toBuffer();
    const file = new File([new Uint8Array(source)], "equipment.jpg", {
      type: "image/jpeg",
    });

    const saved = await resizeAndSaveImage(file);
    const metadata = await sharp(
      await readFile(path.join(uploadDirectory, saved.fileName)),
    ).metadata();

    expect(saved.mimeType).toBe("image/jpeg");
    expect(Math.max(metadata.width ?? 0, metadata.height ?? 0)).toBeLessThanOrEqual(640);

    await removePrivateImage(saved.fileName);
  } finally {
    if (previousUploadDirectory === undefined) {
      delete process.env.UPLOAD_DIR;
    } else {
      process.env.UPLOAD_DIR = previousUploadDirectory;
    }
    await rm(uploadDirectory, { recursive: true, force: true });
  }
});

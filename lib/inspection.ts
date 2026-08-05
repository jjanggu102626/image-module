import { randomUUID } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

import sharp from "sharp";

import type { OcrResult, VisionResult } from "@/lib/types";
import {
  acceptedImageMimeTypeSchema,
  ocrResultSchema,
  visionResultSchema,
} from "@/lib/validators";

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_IMAGE_EDGE = 640;
const PRIVATE_FILE_NAME = /^[0-9a-f-]+\.jpg$/i;

function getUploadDirectory() {
  return process.env.UPLOAD_DIR ?? path.join(process.cwd(), "uploads");
}

export function normalizeOcrResponse(value: unknown): OcrResult {
  return ocrResultSchema.parse(value);
}

export function normalizeVisionResponse(value: unknown): VisionResult {
  return visionResultSchema.parse(value);
}

export async function resizeAndSaveImage(
  file: File,
): Promise<{ fileName: string; mimeType: string }> {
  acceptedImageMimeTypeSchema.parse(file.type);

  if (file.size === 0) {
    throw new Error("Image file cannot be empty");
  }

  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error("Image file must be 10 MB or smaller");
  }

  const output = await sharp(Buffer.from(await file.arrayBuffer()))
    .rotate()
    .resize({
      width: MAX_IMAGE_EDGE,
      height: MAX_IMAGE_EDGE,
      fit: "inside",
      withoutEnlargement: true,
    })
    .jpeg()
    .toBuffer();
  const fileName = `${randomUUID()}.jpg`;
  const uploadDirectory = getUploadDirectory();

  await mkdir(uploadDirectory, { recursive: true });
  await writeFile(path.join(uploadDirectory, fileName), output);

  return { fileName, mimeType: "image/jpeg" };
}

export async function removePrivateImage(fileName: string): Promise<void> {
  if (!PRIVATE_FILE_NAME.test(fileName)) {
    throw new Error("Invalid private image file name");
  }

  try {
    await unlink(path.join(getUploadDirectory(), fileName));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw error;
    }
  }
}

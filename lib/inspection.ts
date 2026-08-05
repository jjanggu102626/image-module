import { randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

import sharp from "sharp";

import { getServerEnv } from "@/lib/env";
import type { OcrResult, VisionResult } from "@/lib/types";
import {
  acceptedImageMimeTypeSchema,
  ocrResultSchema,
  visionResultSchema,
} from "@/lib/validators";

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_IMAGE_EDGE = 640;
const PRIVATE_FILE_NAME = /^[0-9a-f-]+\.jpg$/i;
const NVIDIA_CHAT_COMPLETIONS_URL = "https://integrate.api.nvidia.com/v1/chat/completions";
const NVIDIA_OCR_URL = "https://ai.api.nvidia.com/v1/cv/nvidia/nemotron-ocr-v2";

function getUploadDirectory() {
  return process.env.UPLOAD_DIR ?? path.join(process.cwd(), "uploads");
}

export function getPrivateImagePath(fileName: string): string {
  if (!PRIVATE_FILE_NAME.test(fileName)) {
    throw new Error("Invalid private image file name");
  }

  return path.join(getUploadDirectory(), fileName);
}

export function normalizeOcrResponse(value: unknown): OcrResult {
  const result = ocrResultSchema.safeParse(value);
  if (result.success) {
    return result.data;
  }

  // The OCR endpoint has its own response contract. A display-mapping mismatch
  // must not prevent the Vision model from inspecting the original image.
  return {
    extractedText: [],
    readings: [],
    unreadableAreas: [],
  };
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
  try {
    await unlink(getPrivateImagePath(fileName));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw error;
    }
  }
}

function parseModelJson(content: string): unknown {
  const withoutFence = content
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");

  return JSON.parse(withoutFence);
}

function messageContent(payload: unknown): string {
  if (
    !payload ||
    typeof payload !== "object" ||
    !("choices" in payload) ||
    !Array.isArray(payload.choices) ||
    !payload.choices[0] ||
    typeof payload.choices[0] !== "object" ||
    !("message" in payload.choices[0]) ||
    !payload.choices[0].message ||
    typeof payload.choices[0].message !== "object" ||
    !("content" in payload.choices[0].message)
  ) {
    throw new Error("NVIDIA response did not contain a message.");
  }

  const { content } = payload.choices[0].message as { content?: unknown };
  if (typeof content !== "string") {
    throw new Error("NVIDIA response message was not text.");
  }

  return content;
}

async function callNvidiaModel(
  apiKey: string,
  model: string,
  messages: unknown[],
): Promise<string> {
  const response = await fetch(NVIDIA_CHAT_COMPLETIONS_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      messages,
      temperature: 0,
    }),
  });

  if (!response.ok) {
    throw new Error("NVIDIA model request failed.");
  }

  return messageContent(await response.json());
}

async function callNvidiaOcr(apiKey: string, imageDataUrl: string): Promise<unknown> {
  const response = await fetch(NVIDIA_OCR_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({ input: [{ type: "image_url", url: imageDataUrl }] }),
  });
  if (!response.ok) throw new Error("NVIDIA OCR request failed.");
  return response.json();
}

export async function runEquipmentInspection({
  imagePath,
  criteria,
}: {
  imagePath: string;
  criteria: string;
}): Promise<{ ocr: OcrResult; vision: VisionResult }> {
  const { NVIDIA_API_KEY } = getServerEnv();
  const image = await readFile(getPrivateImagePath(imagePath));
  const imageDataUrl = `data:image/jpeg;base64,${image.toString("base64")}`;
  const ocrContent = await callNvidiaOcr(NVIDIA_API_KEY, imageDataUrl);
  /* const legacyOcrContent = await callNvidiaModel(NVIDIA_API_KEY, "nvidia/nemotron-ocr-v2", [
    {
      role: "system",
      content:
        "Return only JSON with extractedText, readings, and unreadableAreas. Each value must be an array of strings.",
    },
    {
      role: "user",
      content: [
        { type: "text", text: "이미지의 설비 표기와 수치를 정확히 읽고, 읽기 어려운 영역을 기록하세요." },
        { type: "image_url", image_url: { url: imageDataUrl } },
      ],
    },
  ]); */
  const ocr = normalizeOcrResponse(ocrContent);
  const visionContent = await callNvidiaModel(
    NVIDIA_API_KEY,
    "nvidia/nemotron-nano-12b-v2-vl",
    [
      {
        role: "system",
        content:
          "Return only JSON matching this exact contract: {verdict: 'normal'|'defective', confidence: integer 0-100, summary: string, anomalies: [{type: string, severity: 'low'|'medium'|'high', location: string, evidence: string}], ocrEvidence: string[]}.",
      },
      {
        role: "user",
        content: [
          {
            type: "text",
            text: `판정 기준: ${criteria}\nOCR 근거: ${JSON.stringify(ocr)}`,
          },
          { type: "image_url", image_url: { url: imageDataUrl } },
        ],
      },
    ],
  );

  return { ocr, vision: normalizeVisionResponse(parseModelJson(visionContent)) };
}

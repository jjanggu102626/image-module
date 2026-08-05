import { z } from "zod";

export const acceptedImageMimeTypeSchema = z.enum([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

export const criteriaSchema = z.string().trim().min(1).max(2_000);

export const ocrResultSchema = z.object({
  extractedText: z.array(z.string()),
  readings: z.array(z.string()),
  unreadableAreas: z.array(z.string()),
});

export const inspectionAnomalySchema = z.object({
  type: z.string().min(1),
  severity: z.enum(["low", "medium", "high"]),
  location: z.string().min(1),
  evidence: z.string().min(1),
});

export const visionResultSchema = z.object({
  verdict: z.enum(["normal", "defective"]),
  confidence: z.number().int().min(0).max(100),
  summary: z.string().min(1),
  anomalies: z.array(inspectionAnomalySchema),
  ocrEvidence: z.array(z.string()),
});

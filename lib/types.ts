export type OcrResult = {
  extractedText: string[];
  readings: string[];
  unreadableAreas: string[];
};

export type InspectionAnomaly = {
  type: string;
  severity: "low" | "medium" | "high";
  location: string;
  evidence: string;
};

export type VisionResult = {
  verdict: "normal" | "defective";
  confidence: number;
  summary: string;
  anomalies: InspectionAnomaly[];
  ocrEvidence: string[];
};

export type InspectionListItem = VisionResult & {
  id: string;
  ocrResult: OcrResult;
  createdAt: string;
};

export type InspectionResult = InspectionListItem & {
  criteria: string;
  imageMimeType: string;
};

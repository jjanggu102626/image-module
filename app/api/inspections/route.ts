import { UnauthorizedError, requireCurrentUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import {
  removePrivateImage,
  resizeAndSaveImage,
  runEquipmentInspection,
} from "@/lib/inspection";
import type { InspectionListItem, OcrResult, VisionResult } from "@/lib/types";
import { criteriaSchema } from "@/lib/validators";

export const runtime = "nodejs";

export type InspectionRow = {
  id: string;
  verdict: VisionResult["verdict"];
  confidence: number;
  summary: string;
  anomalies: VisionResult["anomalies"] | string;
  ocr_result: OcrResult | string;
  created_at: Date;
};

export function toInspectionListItem(row: InspectionRow): InspectionListItem {
  const ocrResult = typeof row.ocr_result === "string" ? JSON.parse(row.ocr_result) : row.ocr_result;

  return {
    id: row.id,
    verdict: row.verdict,
    confidence: row.confidence,
    summary: row.summary,
    anomalies: typeof row.anomalies === "string" ? JSON.parse(row.anomalies) : row.anomalies,
    ocrResult,
    ocrEvidence: ocrResult.extractedText,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

function errorResponse(status: number, error: string) {
  return Response.json({ error }, { status });
}

export async function POST(request: Request) {
  let user;
  try {
    user = await requireCurrentUser();
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return errorResponse(401, "로그인이 필요합니다.");
    }
    return errorResponse(500, "인증 상태를 확인할 수 없습니다.");
  }

  let savedImage: { fileName: string; mimeType: string } | undefined;
  let failureStatus = 400;
  try {
    const formData = await request.formData();
    const criteria = criteriaSchema.parse(formData.get("criteria"));
    const image = formData.get("image");
    if (!(image instanceof File)) {
      return errorResponse(400, "사진 파일을 선택하세요.");
    }

    savedImage = await resizeAndSaveImage(image);
    failureStatus = 502;
    const { ocr, vision } = await runEquipmentInspection({
      imagePath: savedImage.fileName,
      criteria,
    });
    failureStatus = 500;
    const [row] = (await sql`
      INSERT INTO inspections (
        user_id, image_file, criteria, verdict, confidence, summary, anomalies, ocr_result
      )
      VALUES (
        ${user.id}, ${savedImage.fileName}, ${criteria}, ${vision.verdict},
        ${vision.confidence}, ${vision.summary}, ${JSON.stringify(vision.anomalies)},
        ${JSON.stringify(ocr)}
      )
      RETURNING id, verdict, confidence, summary, anomalies, ocr_result, created_at
    `) as InspectionRow[];

    if (!row) {
      throw new Error("Inspection insert did not return a row.");
    }

    return Response.json(toInspectionListItem(row), { status: 201 });
  } catch {
    console.error("Inspection processing failed before the inspection record was saved.");
    if (savedImage) {
      try {
        await removePrivateImage(savedImage.fileName);
      } catch {
        // The original request failure is more actionable than best-effort cleanup.
      }
    }

    if (failureStatus === 400) {
      return errorResponse(400, "사진 또는 판정 기준이 올바르지 않습니다.");
    }
    return errorResponse(
      failureStatus,
      failureStatus === 502 ? "AI 판정에 실패했습니다. 다시 시도하세요." : "검사 기록 저장에 실패했습니다.",
    );
  }
}

export async function GET(_request: Request) {
  void _request;
  let user;
  try {
    user = await requireCurrentUser();
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return errorResponse(401, "로그인이 필요합니다.");
    }
    return errorResponse(500, "인증 상태를 확인할 수 없습니다.");
  }

  try {
    const rows = (await sql`
      SELECT id, verdict, confidence, summary, anomalies, ocr_result, created_at
      FROM inspections
      WHERE user_id = ${user.id}
      ORDER BY created_at DESC, id DESC
      LIMIT ${6}
    `) as InspectionRow[];
    return Response.json(rows.map(toInspectionListItem));
  } catch {
    return errorResponse(500, "검사 기록을 불러오지 못했습니다.");
  }
}

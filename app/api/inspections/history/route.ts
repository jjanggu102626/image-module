import { UnauthorizedError, requireCurrentUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { toInspectionListItem, type InspectionRow } from "@/app/api/inspections/route";

export const runtime = "nodejs";

const PAGE_SIZE = 6;

type Cursor = { createdAt: string; id: string };

function parseCursor(value: string | null): Cursor | null {
  if (!value) {
    return null;
  }

  try {
    const decoded = JSON.parse(Buffer.from(value, "base64url").toString("utf8")) as unknown;
    if (
      !decoded ||
      typeof decoded !== "object" ||
      !("createdAt" in decoded) ||
      !("id" in decoded) ||
      typeof decoded.createdAt !== "string" ||
      typeof decoded.id !== "string" ||
      Number.isNaN(new Date(decoded.createdAt).getTime())
    ) {
      return null;
    }
    return { createdAt: decoded.createdAt, id: decoded.id };
  } catch {
    return null;
  }
}

function encodeCursor(item: { createdAt: string; id: string }): string {
  return Buffer.from(JSON.stringify({ createdAt: item.createdAt, id: item.id })).toString("base64url");
}

function errorResponse(status: number, error: string) {
  return Response.json({ error }, { status });
}

export async function GET(request: Request) {
  let user;
  try {
    user = await requireCurrentUser();
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return errorResponse(401, "로그인이 필요합니다.");
    }
    return errorResponse(500, "인증 상태를 확인할 수 없습니다.");
  }

  const cursorValue = new URL(request.url).searchParams.get("cursor");
  const cursor = parseCursor(cursorValue);
  if (cursorValue && !cursor) {
    return errorResponse(400, "이력 커서가 올바르지 않습니다.");
  }

  try {
    const rows = (cursor
      ? await sql`
          SELECT id, verdict, confidence, summary, anomalies, ocr_result, created_at
          FROM inspections
          WHERE user_id = ${user.id}
            AND (created_at, id) < (${new Date(cursor.createdAt)}, ${cursor.id})
          ORDER BY created_at DESC, id DESC
          LIMIT ${PAGE_SIZE + 1}
        `
      : await sql`
          SELECT id, verdict, confidence, summary, anomalies, ocr_result, created_at
          FROM inspections
          WHERE user_id = ${user.id}
          ORDER BY created_at DESC, id DESC
          LIMIT ${PAGE_SIZE + 1}
        `) as InspectionRow[];
    const items = rows.slice(0, PAGE_SIZE).map(toInspectionListItem);
    const nextCursor = rows.length > PAGE_SIZE && items.at(-1) ? encodeCursor(items.at(-1)!) : null;

    return Response.json({ items, nextCursor });
  } catch {
    return errorResponse(500, "검사 이력을 불러오지 못했습니다.");
  }
}

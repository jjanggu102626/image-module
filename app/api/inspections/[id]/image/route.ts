import { readFile } from "node:fs/promises";

import { UnauthorizedError, requireCurrentUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { getPrivateImagePath } from "@/lib/inspection";

export const runtime = "nodejs";

type ImageRow = { image_file: string };

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  let user;
  try {
    user = await requireCurrentUser();
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return Response.json({ error: "로그인이 필요합니다." }, { status: 401 });
    }
    return Response.json({ error: "인증 상태를 확인할 수 없습니다." }, { status: 500 });
  }

  const { id } = await params;
  try {
    const [inspection] = (await sql`
      SELECT image_file
      FROM inspections
      WHERE id = ${id} AND user_id = ${user.id}
      LIMIT 1
    `) as ImageRow[];
    if (!inspection) {
      return new Response(null, { status: 404 });
    }

    const image = await readFile(getPrivateImagePath(inspection.image_file));
    return new Response(new Uint8Array(image), {
      headers: {
        "Content-Type": "image/jpeg",
        "Cache-Control": "private, no-store",
      },
    });
  } catch {
    return new Response(null, { status: 404 });
  }
}

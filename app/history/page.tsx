import { redirect } from "next/navigation";

import { toInspectionListItem, type InspectionRow } from "@/app/api/inspections/route";
import { AppHeader } from "@/components/app-header";
import { HistoryList } from "@/components/history-list";
import { getCurrentUser } from "@/lib/auth";
import { sql } from "@/lib/db";

const PAGE_SIZE = 6;

export default async function HistoryPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const rows = (await sql`
    SELECT id, verdict, confidence, summary, anomalies, ocr_result, created_at
    FROM inspections
    WHERE user_id = ${user.id}
    ORDER BY created_at DESC, id DESC
    LIMIT ${PAGE_SIZE + 1}
  `) as InspectionRow[];
  const initialItems = rows.slice(0, PAGE_SIZE).map(toInspectionListItem);
  const lastItem = initialItems.at(-1);
  const initialNextCursor = rows.length > PAGE_SIZE && lastItem ? Buffer.from(JSON.stringify({ createdAt: lastItem.createdAt, id: lastItem.id })).toString("base64url") : null;

  return (
    <main className="app-shell">
      <AppHeader email={user.email} />
      <section className="history-page panel" aria-labelledby="history-title">
        <div className="section-heading"><p className="eyebrow">검사 이력</p><h1 id="history-title">내 모든 검사 기록</h1><p>사진, 판정 결과, 인식한 텍스트와 특이점을 확인할 수 있습니다.</p></div>
        <HistoryList initialItems={initialItems} initialNextCursor={initialNextCursor} />
      </section>
    </main>
  );
}

import { redirect } from "next/navigation";

import { toInspectionListItem, type InspectionRow } from "@/app/api/inspections/route";
import { AppHeader } from "@/components/app-header";
import { InspectionList } from "@/components/inspection-list";
import { getCurrentUser } from "@/lib/auth";
import { sql } from "@/lib/db";

export default async function Home() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const rows = (await sql`
    SELECT id, verdict, confidence, summary, anomalies, ocr_result, created_at
    FROM inspections
    WHERE user_id = ${user.id}
    ORDER BY created_at DESC, id DESC
    LIMIT ${6}
  `) as InspectionRow[];

  return <main className="app-shell"><AppHeader email={user.email} /><InspectionList initialItems={rows.map(toInspectionListItem)} /></main>;
}

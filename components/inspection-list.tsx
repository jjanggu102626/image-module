"use client";

import { useState } from "react";

import { InspectionCard } from "@/components/inspection-card";
import { InspectionForm } from "@/components/inspection-form";
import type { InspectionListItem } from "@/lib/types";

export function InspectionList({ initialItems }: { initialItems: InspectionListItem[] }) {
  const [items, setItems] = useState(initialItems);

  return (
    <>
      <section className="panel" aria-labelledby="new-inspection-title">
        <div className="section-heading"><p className="eyebrow">새 검사</p><h1 id="new-inspection-title">설비 사진을 판정합니다</h1><p>사진과 판정 기준을 보내면 글자·수치 인식과 특이점 판정을 진행합니다.</p></div>
        <InspectionForm onCreated={(inspection) => setItems((current) => [inspection, ...current].slice(0, 6))} />
      </section>
      <section className="recent-inspections" aria-labelledby="recent-inspections-title">
        <div className="section-heading section-heading-row"><div><p className="eyebrow">최근 검사</p><h2 id="recent-inspections-title">내 최근 검사 6건</h2></div><a href="/history">전체 이력 보기</a></div>
        {items.length === 0 ? <p className="empty-state" role="status">아직 검사 기록이 없습니다. 첫 설비 사진을 검사해 보세요.</p> : <div className="inspection-grid">{items.map((inspection) => <InspectionCard key={inspection.id} inspection={inspection} />)}</div>}
      </section>
    </>
  );
}

"use client";

import { useState } from "react";

import { InspectionCard } from "@/components/inspection-card";
import type { InspectionListItem } from "@/lib/types";

type HistoryPayload = { items: InspectionListItem[]; nextCursor: string | null };

export function HistoryList({ initialItems, initialNextCursor }: { initialItems: InspectionListItem[]; initialNextCursor: string | null }) {
  const [items, setItems] = useState(initialItems);
  const [nextCursor, setNextCursor] = useState(initialNextCursor);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function loadMore() {
    if (!nextCursor || isLoading) return;
    setError(null);
    setIsLoading(true);
    try {
      const response = await fetch(`/api/inspections/history?cursor=${encodeURIComponent(nextCursor)}`);
      const payload = (await response.json().catch(() => null)) as HistoryPayload | { error?: string } | null;
      if (!response.ok || !payload || !("items" in payload)) {
        const message = payload && "error" in payload && typeof payload.error === "string" ? payload.error : "검사 이력을 불러오지 못했습니다. 다시 시도해 주세요.";
        throw new Error(message);
      }
      setItems((current) => [...current, ...payload.items]);
      setNextCursor(payload.nextCursor);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "검사 이력을 불러오지 못했습니다.");
    } finally {
      setIsLoading(false);
    }
  }

  if (items.length === 0) return <p className="empty-state" role="status">아직 검사 이력이 없습니다.</p>;

  return (
    <section aria-label="전체 검사 이력">
      <div className="inspection-grid">{items.map((inspection) => <InspectionCard key={inspection.id} inspection={inspection} />)}</div>
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      {nextCursor ? <button className="secondary-button" type="button" onClick={loadMore} disabled={isLoading}>{isLoading ? "검사 이력을 불러오는 중" : "더 보기"}</button> : <p className="history-end" role="status">모든 검사 이력을 확인했습니다.</p>}
    </section>
  );
}

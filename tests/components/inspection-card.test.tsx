import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";

import { InspectionCard } from "@/components/inspection-card";

it("renders a defective inspection with its Korean status and confidence", () => {
  render(
    <InspectionCard
      inspection={{
        id: "1",
        verdict: "defective",
        confidence: 91,
        summary: "누유가 확인되었습니다.",
        anomalies: [],
        ocrResult: { extractedText: [], readings: [], unreadableAreas: [] },
        ocrEvidence: [],
        createdAt: "2026-08-05T00:00:00.000Z",
      }}
    />,
  );

  expect(screen.getByText("불량")).toBeInTheDocument();
  expect(screen.getByText("91%")).toBeInTheDocument();
});

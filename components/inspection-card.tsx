import type { InspectionListItem } from "@/lib/types";

type InspectionCardProps = {
  inspection: InspectionListItem;
};

const verdictCopy = {
  normal: "정상",
  defective: "불량",
} as const;

const severityCopy = {
  low: "낮음",
  medium: "보통",
  high: "높음",
} as const;

const dateFormatter = new Intl.DateTimeFormat("ko-KR", {
  dateStyle: "medium",
  timeStyle: "short",
});

export function InspectionCard({ inspection }: InspectionCardProps) {
  const ocrText = [...inspection.ocrResult.extractedText, ...inspection.ocrResult.readings];

  return (
    <article className="inspection-card">
      {/* The image endpoint is authenticated and must receive the browser session cookie directly. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        className="inspection-thumbnail"
        src={`/api/inspections/${inspection.id}/image`}
        alt="검사한 설비 사진"
      />
      <div className="inspection-card-content">
        <div className="inspection-card-heading">
          <p className={`verdict verdict-${inspection.verdict}`}>{verdictCopy[inspection.verdict]}</p>
          <span className="confidence">{inspection.confidence}%</span>
        </div>
        <p className="inspection-summary">{inspection.summary}</p>
        <time dateTime={inspection.createdAt}>{dateFormatter.format(new Date(inspection.createdAt))}</time>

        {inspection.anomalies.length > 0 ? (
          <ul className="anomaly-list" aria-label="발견된 특이점">
            {inspection.anomalies.map((anomaly, index) => (
              <li key={`${anomaly.type}-${anomaly.location}-${index}`}>
                <strong>{anomaly.type}</strong>
                <span className={`severity severity-${anomaly.severity}`}>
                  {severityCopy[anomaly.severity]}
                </span>
                <span>{anomaly.location}: {anomaly.evidence}</span>
              </li>
            ))}
          </ul>
        ) : null}

        {ocrText.length > 0 ? (
          <p className="ocr-text">
            <strong>인식한 텍스트:</strong> {ocrText.join(" · ")}
          </p>
        ) : null}
      </div>
    </article>
  );
}

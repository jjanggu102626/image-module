"use client";

import { type ChangeEvent, type FormEvent, useEffect, useRef, useState } from "react";

import type { InspectionListItem } from "@/lib/types";

type InspectionFormProps = { onCreated: (inspection: InspectionListItem) => void };
type ProgressStep = "idle" | "uploading" | "ocr" | "judging";

const progressCopy: Record<Exclude<ProgressStep, "idle">, string> = {
  uploading: "사진을 업로드하고 있습니다.",
  ocr: "사진 속 글자와 수치를 읽고 있습니다.",
  judging: "판정 기준에 따라 특이점을 확인하고 있습니다.",
};

function responseError(payload: unknown) {
  return payload && typeof payload === "object" && "error" in payload && typeof payload.error === "string"
    ? payload.error
    : "검사를 요청하지 못했습니다. 잠시 후 다시 시도해 주세요.";
}

export function InspectionForm({ onCreated }: InspectionFormProps) {
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const [image, setImage] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [criteria, setCriteria] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<ProgressStep>("idle");
  const isPending = progress !== "idle";

  useEffect(() => {
    if (!isPending) return;
    const ocrTimer = window.setTimeout(() => setProgress("ocr"), 750);
    const judgingTimer = window.setTimeout(() => setProgress("judging"), 1_750);
    return () => {
      window.clearTimeout(ocrTimer);
      window.clearTimeout(judgingTimer);
    };
  }, [isPending]);

  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  function handleImageChange(event: ChangeEvent<HTMLInputElement>) {
    const nextImage = event.target.files?.[0] ?? null;
    setImage(nextImage);
    setError(null);
    setPreviewUrl((currentUrl) => {
      if (currentUrl) URL.revokeObjectURL(currentUrl);
      return nextImage ? URL.createObjectURL(nextImage) : null;
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isPending) return;
    if (!image) {
      setError("검사할 사진을 선택해 주세요.");
      return;
    }
    if (!criteria.trim()) {
      setError("판정 기준을 입력해 주세요.");
      return;
    }

    setError(null);
    setProgress("uploading");
    const formData = new FormData();
    formData.set("image", image);
    formData.set("criteria", criteria.trim());

    try {
      const response = await fetch("/api/inspections", { method: "POST", body: formData });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(responseError(payload));
      onCreated(payload as InspectionListItem);
      setImage(null);
      setCriteria("");
      if (galleryInputRef.current) galleryInputRef.current.value = "";
      if (cameraInputRef.current) cameraInputRef.current.value = "";
      setPreviewUrl(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "검사를 요청하지 못했습니다.");
    } finally {
      setProgress("idle");
    }
  }

  return (
    <form className="inspection-form" onSubmit={handleSubmit}>
      <div className="form-field">
        <label htmlFor="inspection-image">설비 사진</label>
        <label htmlFor="inspection-image">앨범 또는 파일</label>
        <input ref={galleryInputRef} id="inspection-image" name="image" type="file" accept="image/*" onChange={handleImageChange} disabled={isPending} />
        <label htmlFor="inspection-camera">카메라 촬영</label>
        <input ref={cameraInputRef} id="inspection-camera" name="camera" type="file" accept="image/*" capture="environment" onChange={handleImageChange} disabled={isPending} />
        <p className="field-hint">사진을 선택하거나 카메라로 촬영하세요. 긴 변은 640px로 처리됩니다.</p>
      </div>
      {previewUrl ? (
        // Object URLs are only available in the browser, so they cannot use the Next.js image optimizer.
        // eslint-disable-next-line @next/next/no-img-element
        <img className="image-preview" src={previewUrl} alt="선택한 설비 사진 미리보기" />
      ) : null}
      <div className="form-field">
        <label htmlFor="inspection-criteria">판정 기준</label>
        <textarea id="inspection-criteria" name="criteria" rows={4} value={criteria} onChange={(event) => setCriteria(event.target.value)} placeholder="예: 균열, 누유, 부식이 있으면 불량으로 판정" disabled={isPending} />
      </div>
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      {isPending ? <p className="form-progress" role="status" aria-live="polite">{progressCopy[progress]}</p> : null}
      <button className="primary-button" type="submit" disabled={isPending}>{isPending ? "검사 중" : "검사하기"}</button>
    </form>
  );
}

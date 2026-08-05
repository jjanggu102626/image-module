import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  currentUser,
  fetchMock,
  getPrivateImagePath,
  queryResults,
  readFile,
  queries,
  removePrivateImage,
  requireCurrentUser,
  resizeAndSaveImage,
  runEquipmentInspection,
  sql,
  UnauthorizedError,
} = vi.hoisted(() => {
  class UnauthorizedError extends Error {}
  const currentUser = { id: "user-1", email: "worker@example.com", createdAt: new Date() };
  const queryResults: unknown[][] = [];
  const queries: Array<{ text: string; values: unknown[] }> = [];
  const sql = vi.fn(async (strings: TemplateStringsArray, ...values: unknown[]) => {
    queries.push({ text: strings.join("?"), values });
    return queryResults.shift() ?? [];
  });

  return {
    currentUser,
    fetchMock: vi.fn(),
    getPrivateImagePath: vi.fn((fileName: string) => `/private/${fileName}`),
    queryResults,
    readFile: vi.fn(),
    queries,
    removePrivateImage: vi.fn(),
    requireCurrentUser: vi.fn(),
    resizeAndSaveImage: vi.fn(),
    runEquipmentInspection: vi.fn(),
    sql,
    UnauthorizedError,
  };
});

vi.mock("@/lib/auth", () => ({ requireCurrentUser, UnauthorizedError }));
vi.mock("@/lib/db", () => ({ sql }));
vi.mock("@/lib/inspection", () => ({
  getPrivateImagePath,
  removePrivateImage,
  resizeAndSaveImage,
  runEquipmentInspection,
}));
vi.mock("node:fs/promises", () => ({ readFile }));

import { GET as getHistory } from "@/app/api/inspections/history/route";
import { GET as getImage } from "@/app/api/inspections/[id]/image/route";
import { GET, POST } from "@/app/api/inspections/route";

const ocr = {
  extractedText: ["P-201"],
  readings: ["70 PSI"],
  unreadableAreas: [],
};

const vision = {
  verdict: "defective" as const,
  confidence: 91,
  summary: "Valve leak found",
  anomalies: [
    { type: "leak", severity: "high" as const, location: "valve", evidence: "wet surface" },
  ],
  ocrEvidence: ["P-201"],
};

function inspectionForm() {
  const form = new FormData();
  form.set("criteria", "균열, 누유, 부식이 있으면 불량");
  form.set("image", new File(["image"], "equipment.jpg", { type: "image/jpeg" }));
  return form;
}

beforeEach(() => {
  queryResults.length = 0;
  queries.length = 0;
  sql.mockClear();
  fetchMock.mockReset();
  getPrivateImagePath.mockClear();
  requireCurrentUser.mockReset();
  resizeAndSaveImage.mockReset();
  readFile.mockReset();
  runEquipmentInspection.mockReset();
  removePrivateImage.mockReset();
  requireCurrentUser.mockResolvedValue(currentUser);
  resizeAndSaveImage.mockResolvedValue({ fileName: "stored.jpg", mimeType: "image/jpeg" });
  runEquipmentInspection.mockResolvedValue({ ocr, vision });
  readFile.mockResolvedValue(Buffer.from("resized-image"));
});

describe("inspection routes", () => {
  it("rejects an inspection request before reading the upload when no user is authenticated", async () => {
    requireCurrentUser.mockRejectedValue(new UnauthorizedError());

    const response = await POST(
      new Request("http://test/api/inspections", { method: "POST", body: inspectionForm() }),
    );

    expect(response.status).toBe(401);
    expect(resizeAndSaveImage).not.toHaveBeenCalled();
  });

  it("removes the stored file when the model inspection fails", async () => {
    process.env.NVIDIA_API_KEY = "nvidia-secret";
    runEquipmentInspection.mockRejectedValue(new Error("nvidia-secret invalid model response"));

    const response = await POST(
      new Request("http://test/api/inspections", { method: "POST", body: inspectionForm() }),
    );

    expect(response.status).toBe(502);
    expect(removePrivateImage).toHaveBeenCalledWith("stored.jpg");
    expect(await response.text()).not.toContain("nvidia-secret");
  });

  it("removes the stored file when persistence fails", async () => {
    sql.mockRejectedValueOnce(new Error("database unavailable"));

    const response = await POST(
      new Request("http://test/api/inspections", { method: "POST", body: inspectionForm() }),
    );

    expect(response.status).toBe(500);
    expect(removePrivateImage).toHaveBeenCalledWith("stored.jpg");
  });

  it("persists a normalized inspection only after saving and both model stages succeed", async () => {
    queryResults.push([
      {
        id: "inspection-1",
        verdict: "defective",
        confidence: 91,
        summary: "Valve leak found",
        anomalies: vision.anomalies,
        ocr_result: ocr,
        created_at: new Date("2026-08-05T12:00:00Z"),
      },
    ]);

    const response = await POST(
      new Request("http://test/api/inspections", { method: "POST", body: inspectionForm() }),
    );

    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toMatchObject({
      id: "inspection-1",
      verdict: "defective",
      ocrResult: ocr,
    });
    expect(resizeAndSaveImage.mock.invocationCallOrder[0]).toBeLessThan(
      runEquipmentInspection.mock.invocationCallOrder[0]!,
    );
    expect(runEquipmentInspection.mock.invocationCallOrder[0]).toBeLessThan(
      sql.mock.invocationCallOrder[0]!,
    );
    expect(queries[0]?.values).toContain("user-1");
    expect(queries[0]?.values).toContain("stored.jpg");
  });

  it("lists at most six of the current user's latest inspections", async () => {
    queryResults.push([
      {
        id: "inspection-6",
        verdict: "normal",
        confidence: 98,
        summary: "No anomaly",
        anomalies: [],
        ocr_result: ocr,
        created_at: new Date("2026-08-05T12:00:00Z"),
      },
    ]);

    const response = await GET(new Request("http://test/api/inspections?limit=99"));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toHaveLength(1);
    expect(queries[0]?.values).toEqual(["user-1", 6]);
  });

  it("continues the current user's history from an opaque base64 cursor", async () => {
    const cursor = Buffer.from(
      JSON.stringify({ createdAt: "2026-08-05T12:00:00.000Z", id: "inspection-2" }),
    ).toString("base64url");
    queryResults.push(
      Array.from({ length: 7 }, (_, index) => ({
        id: `inspection-${index + 1}`,
        verdict: "normal",
        confidence: 98,
        summary: "No anomaly",
        anomalies: [],
        ocr_result: ocr,
        created_at: new Date(`2026-08-05T${String(11 - index).padStart(2, "0")}:00:00Z`),
      })),
    );

    const response = await getHistory(
      new Request(`http://test/api/inspections/history?cursor=${cursor}`),
    );
    const body = (await response.json()) as { items: Array<{ id: string }>; nextCursor: string | null };

    expect(response.status).toBe(200);
    expect(body.items).toHaveLength(6);
    if (!body.nextCursor) {
      throw new Error("Expected a continuation cursor.");
    }
    expect(JSON.parse(Buffer.from(body.nextCursor, "base64url").toString("utf8"))).toEqual({
      createdAt: "2026-08-05T06:00:00.000Z",
      id: "inspection-6",
    });
    expect(queries[0]?.values).toEqual([
      "user-1",
      new Date("2026-08-05T12:00:00.000Z"),
      "inspection-2",
      7,
    ]);
  });

  it("returns 404 instead of another user's private image", async () => {
    queryResults.push([]);

    const response = await getImage(new Request("http://test/api/inspections/inspection-2/image"), {
      params: Promise.resolve({ id: "inspection-2" }),
    });

    expect(response.status).toBe(404);
    expect(queries[0]?.values).toEqual(["inspection-2", "user-1"]);
  });

  it("streams an owned image as its private JPEG", async () => {
    queryResults.push([{ image_file: "stored.jpg" }]);

    const response = await getImage(new Request("http://test/api/inspections/inspection-1/image"), {
      params: Promise.resolve({ id: "inspection-1" }),
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("image/jpeg");
    await expect(response.text()).resolves.toBe("resized-image");
    expect(getPrivateImagePath).toHaveBeenCalledWith("stored.jpg");
  });
});

describe("NVIDIA inspection orchestration", () => {
  it("runs OCR before Vision with the resized image and normalized OCR evidence", async () => {
    fetchMock
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify(ocr),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ choices: [{ message: { content: JSON.stringify(vision) } }] }),
          { status: 200 },
        ),
      );
    vi.stubGlobal("fetch", fetchMock);
    process.env.NVIDIA_API_KEY = "nvidia-secret";
    process.env.DATABASE_URL = "postgres://test";
    process.env.SESSION_SECRET = "test-secret";

    const { runEquipmentInspection: actualRunEquipmentInspection } = await vi.importActual<
      typeof import("@/lib/inspection")
    >("@/lib/inspection");
    const result = await actualRunEquipmentInspection({
      imagePath: "11111111-1111-1111-1111-111111111111.jpg",
      criteria: "누유가 있으면 불량",
    });

    expect(result).toEqual({ ocr, vision });
    const ocrOptions = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(ocrOptions.headers).toMatchObject({ Authorization: "Bearer nvidia-secret" });
    expect(ocrOptions.headers).toMatchObject({
      Accept: "application/json",
    });
    expect(JSON.parse(ocrOptions.body as string)).toMatchObject({
      input: [{ type: "image_url", url: expect.stringMatching(/^data:image\/jpeg;base64,/) }],
    });
    const visionRequest = JSON.parse(fetchMock.mock.calls[1]?.[1]?.body as string);
    expect(visionRequest.model).toBe("nvidia/nemotron-nano-12b-v2-vl");
    expect(visionRequest.messages[1].content).toHaveLength(2);
    expect(visionRequest.messages[1].content[0].text).toContain(`OCR 근거: ${JSON.stringify(ocr)}`);
    expect(visionRequest.messages[1].content[1]).toMatchObject({
      type: "image_url",
      image_url: { url: expect.stringMatching(/^data:image\/jpeg;base64,/) },
    });
  });

  it("rejects malformed Vision JSON without leaking the NVIDIA key", async () => {
    fetchMock
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify(ocr),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ choices: [{ message: { content: "not json" } }] }), {
          status: 200,
        }),
      );
    vi.stubGlobal("fetch", fetchMock);
    process.env.NVIDIA_API_KEY = "nvidia-secret";
    process.env.DATABASE_URL = "postgres://test";
    process.env.SESSION_SECRET = "test-secret";

    const { runEquipmentInspection: actualRunEquipmentInspection } = await vi.importActual<
      typeof import("@/lib/inspection")
    >("@/lib/inspection");

    await expect(
      actualRunEquipmentInspection({ imagePath: "11111111-1111-1111-1111-111111111111.jpg", criteria: "누유가 있으면 불량" }),
    ).rejects.toThrow();
  });

  it("rejects an NVIDIA model error response", async () => {
    fetchMock.mockResolvedValueOnce(new Response("upstream failure", { status: 500 }));
    vi.stubGlobal("fetch", fetchMock);
    process.env.NVIDIA_API_KEY = "nvidia-secret";
    process.env.DATABASE_URL = "postgres://test";
    process.env.SESSION_SECRET = "test-secret";

    const { runEquipmentInspection: actualRunEquipmentInspection } = await vi.importActual<
      typeof import("@/lib/inspection")
    >("@/lib/inspection");

    await expect(
      actualRunEquipmentInspection({ imagePath: "11111111-1111-1111-1111-111111111111.jpg", criteria: "누유가 있으면 불량" }),
    ).rejects.toThrow("NVIDIA");
  });
});

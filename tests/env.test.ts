import { beforeEach, expect, it } from "vitest";
import { getServerEnv } from "@/lib/env";

beforeEach(() => {
  delete process.env.DATABASE_URL;
  delete process.env.NVIDIA_API_KEY;
  delete process.env.SESSION_SECRET;
});

it("rejects a missing required server variable", () => {
  expect(() => getServerEnv()).toThrow("DATABASE_URL");
});

it("returns complete server configuration", () => {
  process.env.DATABASE_URL = "postgresql://example";
  process.env.NVIDIA_API_KEY = "key";
  process.env.SESSION_SECRET = "a-long-test-secret";

  expect(getServerEnv().UPLOAD_DIR).toContain("uploads");
});

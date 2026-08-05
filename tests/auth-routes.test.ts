import { beforeEach, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({
  createUser: vi.fn(),
  verifyUser: vi.fn(),
  createSession: vi.fn(),
  deleteCurrentSession: vi.fn(),
  getCurrentUser: vi.fn(),
}));

vi.mock("@/lib/auth", () => auth);

import { POST as login } from "@/app/api/auth/login/route";
import { POST as logout } from "@/app/api/auth/logout/route";
import { GET as me } from "@/app/api/auth/me/route";
import { POST as signup } from "@/app/api/auth/signup/route";

const user = {
  id: "user-1",
  email: "worker@example.com",
  createdAt: new Date("2026-08-05T00:00:00Z"),
};
const credentials = { email: user.email, password: "secure-pass-123" };

function jsonRequest(url: string, body: unknown) {
  return new Request(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
});

it("creates a session only after successful signup", async () => {
  auth.createUser.mockResolvedValue(user);

  const response = await signup(jsonRequest("http://test/api/auth/signup", credentials));

  expect(response.status).toBe(201);
  await expect(response.json()).resolves.toEqual({ user: { ...user, createdAt: user.createdAt.toJSON() } });
  expect(auth.createSession).toHaveBeenCalledWith(user.id);
});

it("returns a conflict without creating a session for a duplicate signup", async () => {
  auth.createUser.mockRejectedValue(Object.assign(new Error("duplicate"), { code: "23505" }));

  const response = await signup(jsonRequest("http://test/api/auth/signup", credentials));

  expect(response.status).toBe(409);
  await expect(response.json()).resolves.toEqual({ error: "이미 사용 중인 이메일입니다." });
  expect(auth.createSession).not.toHaveBeenCalled();
});

it("returns a generic unauthorized response without creating a session for invalid login", async () => {
  auth.verifyUser.mockResolvedValue(null);

  const response = await login(jsonRequest("http://test/api/auth/login", credentials));

  expect(response.status).toBe(401);
  await expect(response.json()).resolves.toEqual({ error: "이메일 또는 비밀번호가 올바르지 않습니다." });
  expect(auth.createSession).not.toHaveBeenCalled();
});

it("creates a session after successful login", async () => {
  auth.verifyUser.mockResolvedValue(user);

  const response = await login(jsonRequest("http://test/api/auth/login", credentials));

  expect(response.status).toBe(200);
  await expect(response.json()).resolves.toEqual({ user: { ...user, createdAt: user.createdAt.toJSON() } });
  expect(auth.createSession).toHaveBeenCalledWith(user.id);
});

it("rejects malformed credentials before calling authentication", async () => {
  const response = await login(
    jsonRequest("http://test/api/auth/login", { email: "not-an-email", password: "short" }),
  );

  expect(response.status).toBe(400);
  expect(auth.verifyUser).not.toHaveBeenCalled();
});

it("returns the current user only when a session exists", async () => {
  auth.getCurrentUser.mockResolvedValue(user);

  const response = await me();

  expect(response.status).toBe(200);
  await expect(response.json()).resolves.toEqual({ user: { ...user, createdAt: user.createdAt.toJSON() } });
});

it("returns unauthorized when there is no current user", async () => {
  auth.getCurrentUser.mockResolvedValue(null);

  const response = await me();

  expect(response.status).toBe(401);
  await expect(response.json()).resolves.toEqual({ error: "인증이 필요합니다." });
});

it("deletes the active session during logout", async () => {
  const response = await logout();

  expect(response.status).toBe(200);
  await expect(response.json()).resolves.toEqual({ ok: true });
  expect(auth.deleteCurrentSession).toHaveBeenCalledOnce();
});

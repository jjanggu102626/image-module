import { beforeEach, expect, it, vi } from "vitest";

const { cookieStore, executeSql, queries, sql } = vi.hoisted(() => {
  const queries: Array<{ text: string; values: unknown[] }> = [];
  const executeSql = async (strings: TemplateStringsArray, ...values: unknown[]) => {
    const text = strings.join("?");
    queries.push({ text, values });

    if (text.includes("INSERT INTO users")) {
      return [{ id: "user-1", email: values[0], created_at: new Date("2026-08-05T00:00:00Z") }];
    }

    if (text.includes("INSERT INTO sessions")) {
      return [];
    }

    return [];
  };
  const sql = vi.fn(executeSql);
  const cookieStore = {
    get: vi.fn(),
    set: vi.fn(),
    delete: vi.fn(),
  };

  return { cookieStore, executeSql, queries, sql };
});

vi.mock("@/lib/db", () => ({ sql }));
vi.mock("next/headers", () => ({ cookies: vi.fn(async () => cookieStore) }));

import {
  createSession,
  createUser,
  deleteCurrentSession,
  getCurrentUser,
  hashPassword,
  hashSessionToken,
  requireCurrentUser,
  verifyUser,
  verifyPassword,
} from "@/lib/auth";

beforeEach(() => {
  queries.length = 0;
  sql.mockReset();
  sql.mockImplementation(executeSql);
  cookieStore.get.mockReset();
  cookieStore.set.mockReset();
  cookieStore.delete.mockReset();
});

it("never returns the plain password from hashing", async () => {
  const hash = await hashPassword("correct horse battery staple");

  expect(hash).not.toContain("correct horse");
  await expect(verifyPassword("correct horse battery staple", hash)).resolves.toBe(true);
});

it("hashes a session token deterministically for database lookup", () => {
  expect(hashSessionToken("token")).toBe(hashSessionToken("token"));
});

it("inserts a password hash rather than the raw password when creating a user", async () => {
  await createUser("worker@example.com", "correct horse battery staple");

  const query = queries.find(({ text }) => text.includes("INSERT INTO users"));
  const storedPassword = query?.values[1] as string;

  expect(storedPassword).not.toBe("correct horse battery staple");
  await expect(verifyPassword("correct horse battery staple", storedPassword)).resolves.toBe(true);
});

it("returns a user only when the supplied password verifies", async () => {
  const passwordHash = await hashPassword("correct horse battery staple");
  sql.mockImplementationOnce(async () => [
    {
      id: "user-1",
      email: "worker@example.com",
      password_hash: passwordHash,
      created_at: new Date("2026-08-05T00:00:00Z"),
    },
  ]);

  await expect(
    verifyUser("worker@example.com", "correct horse battery staple"),
  ).resolves.toMatchObject({ id: "user-1", email: "worker@example.com" });
  await expect(verifyUser("worker@example.com", "wrong password")).resolves.toBeNull();
});

it("stores only a hash of a newly issued session token and sets a protected cookie", async () => {
  const session = await createSession("user-1");
  const query = queries.find(({ text }) => text.includes("INSERT INTO sessions"));

  expect(query?.values[1]).toBe(hashSessionToken(session.token));
  expect(cookieStore.set).toHaveBeenCalledWith(
    "inspection_session",
    session.token,
    expect.objectContaining({
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      secure: false,
      maxAge: 60 * 60 * 24 * 7,
    }),
  );
});

it("returns null when the database finds no current user for an expired session", async () => {
  cookieStore.get.mockReturnValue({ value: "expired-session-token" });

  await expect(getCurrentUser()).resolves.toBeNull();

  expect(queries[0]?.text).toContain("s.expires_at > NOW()");
  expect(queries[0]?.values[0]).toBe(hashSessionToken("expired-session-token"));
});

it("throws a typed error when authentication is required without a session", async () => {
  await expect(requireCurrentUser()).rejects.toMatchObject({ name: "UnauthorizedError" });
});

it("deletes the current session by its hash and clears the cookie", async () => {
  cookieStore.get.mockReturnValue({ value: "active-session-token" });

  await deleteCurrentSession();

  expect(queries[0]?.text).toContain("DELETE FROM sessions");
  expect(queries[0]?.values[0]).toBe(hashSessionToken("active-session-token"));
  expect(cookieStore.delete).toHaveBeenCalledWith("inspection_session");
});

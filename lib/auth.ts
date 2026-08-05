import { createHash, randomBytes } from "node:crypto";

import bcrypt from "bcryptjs";
import { cookies } from "next/headers";

import { sql } from "@/lib/db";

const COOKIE_NAME = "inspection_session";
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7;
const BCRYPT_COST = 12;

type UserRow = {
  id: string;
  email: string;
  created_at: Date;
  password_hash?: string;
};

export type User = {
  id: string;
  email: string;
  createdAt: Date;
};

export class UnauthorizedError extends Error {
  constructor() {
    super("Authentication is required.");
    this.name = "UnauthorizedError";
  }
}

function toUser(row: UserRow): User {
  return {
    id: row.id,
    email: row.email,
    createdAt: new Date(row.created_at),
  };
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_COST);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function createUser(email: string, password: string): Promise<User> {
  const passwordHash = await hashPassword(password);
  const [user] = (await sql`
    INSERT INTO users (email, password_hash)
    VALUES (${email}, ${passwordHash})
    RETURNING id, email, created_at
  `) as UserRow[];

  if (!user) {
    throw new Error("User creation did not return a user.");
  }

  return toUser(user);
}

export async function verifyUser(email: string, password: string): Promise<User | null> {
  const [user] = (await sql`
    SELECT id, email, password_hash, created_at
    FROM users
    WHERE email = ${email}
  `) as UserRow[];

  if (!user?.password_hash || !(await verifyPassword(password, user.password_hash))) {
    return null;
  }

  return toUser(user);
}

export async function createSession(
  userId: string,
): Promise<{ token: string; expiresAt: Date }> {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_MAX_AGE_SECONDS * 1_000);

  await sql`
    INSERT INTO sessions (user_id, token_hash, expires_at)
    VALUES (${userId}, ${hashSessionToken(token)}, ${expiresAt})
  `;

  const cookieStore = await cookies();
  cookieStore.set(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });

  return { token, expiresAt };
}

export async function getCurrentUser(): Promise<User | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;

  if (!token) {
    return null;
  }

  const [user] = (await sql`
    SELECT u.id, u.email, u.created_at
    FROM sessions s
    INNER JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ${hashSessionToken(token)}
      AND s.expires_at > NOW()
  `) as UserRow[];

  return user ? toUser(user) : null;
}

export async function requireCurrentUser(): Promise<User> {
  const user = await getCurrentUser();

  if (!user) {
    throw new UnauthorizedError();
  }

  return user;
}

export async function deleteCurrentSession(): Promise<void> {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;

  if (token) {
    await sql`
      DELETE FROM sessions
      WHERE token_hash = ${hashSessionToken(token)}
    `;
  }

  cookieStore.delete(COOKIE_NAME);
}

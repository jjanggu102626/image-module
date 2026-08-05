import { createSession, verifyUser } from "@/lib/auth";

import { invalidCredentialsResponse, parseCredentials } from "../credentials";

export const runtime = "nodejs";

const INVALID_LOGIN_MESSAGE = "이메일 또는 비밀번호가 올바르지 않습니다.";

export async function POST(request: Request) {
  const credentials = await parseCredentials(request);

  if (!credentials) {
    return invalidCredentialsResponse();
  }

  const user = await verifyUser(credentials.email, credentials.password);

  if (!user) {
    return Response.json({ error: INVALID_LOGIN_MESSAGE }, { status: 401 });
  }

  await createSession(user.id);

  return Response.json({ user });
}

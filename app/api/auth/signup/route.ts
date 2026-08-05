import { createSession, createUser } from "@/lib/auth";

import { invalidCredentialsResponse, parseCredentials } from "../credentials";

export const runtime = "nodejs";

function isDuplicateEmail(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "23505";
}

export async function POST(request: Request) {
  const credentials = await parseCredentials(request);

  if (!credentials) {
    return invalidCredentialsResponse();
  }

  try {
    const user = await createUser(credentials.email, credentials.password);
    await createSession(user.id);

    return Response.json({ user }, { status: 201 });
  } catch (error) {
    if (isDuplicateEmail(error)) {
      return Response.json({ error: "이미 사용 중인 이메일입니다." }, { status: 409 });
    }

    return Response.json({ error: "요청을 처리하지 못했습니다." }, { status: 500 });
  }
}

import { z } from "zod";

export const credentialsSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(12),
});

export type Credentials = z.infer<typeof credentialsSchema>;

export async function parseCredentials(request: Request): Promise<Credentials | null> {
  try {
    const body: unknown = await request.json();
    const result = credentialsSchema.safeParse(body);

    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

export function invalidCredentialsResponse() {
  return Response.json({ error: "입력 정보를 확인해 주세요." }, { status: 400 });
}

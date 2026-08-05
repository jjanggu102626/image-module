import path from "node:path";

import { z } from "zod";

const serverEnvSchema = z.object({
  DATABASE_URL: z.string().min(1),
  NVIDIA_API_KEY: z.string().min(1),
  SESSION_SECRET: z.string().min(1),
});

export function getServerEnv() {
  const env = serverEnvSchema.parse({
    DATABASE_URL: process.env.DATABASE_URL,
    NVIDIA_API_KEY: process.env.NVIDIA_API_KEY,
    SESSION_SECRET: process.env.SESSION_SECRET,
  });

  return {
    ...env,
    UPLOAD_DIR: path.join(process.cwd(), "uploads"),
  };
}

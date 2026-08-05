import postgres from "postgres";

import { getServerEnv } from "@/lib/env";

export const sql = postgres(getServerEnv().DATABASE_URL, {
  max: 10,
});

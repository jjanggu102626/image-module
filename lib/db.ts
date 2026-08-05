import { neon } from "@neondatabase/serverless";

import { getServerEnv } from "@/lib/env";

export const sql = neon(getServerEnv().DATABASE_URL);

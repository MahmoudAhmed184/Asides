import { Pool as NodePostgresPool } from "pg";

import { getMigrationDatabaseUrl } from "~/db/client.server";
import { serverEnv } from "~/lib/env.server";
import { AppConfigurationError } from "~/lib/errors";

import {
  cleanupExpiredAccountDeletions,
  createPoolCleanupStore,
} from "../../../../scripts/cleanup-account-deletions.mjs";

export function isAuthorizedCronRequest(request: Request) {
  const secret = serverEnv.CRON_SECRET;
  return (
    secret !== undefined &&
    request.headers.get("authorization") === `Bearer ${secret}`
  );
}

export async function runAccountDeletionCleanup() {
  let databaseUrl: string;

  try {
    databaseUrl = getMigrationDatabaseUrl();
  } catch (error) {
    if (error instanceof AppConfigurationError) {
      return { status: "database_unavailable" as const };
    }

    throw error;
  }

  const pool = new NodePostgresPool({
    connectionString: databaseUrl,
    max: 1,
    connectionTimeoutMillis: 5_000,
  });

  try {
    const rawResult = (await cleanupExpiredAccountDeletions({
      store: createPoolCleanupStore(pool),
    })) as CleanupScriptResult;

    return {
      status: "ok" as const,
      result: {
        scanned: rawResult.scanned,
        anonymized: rawResult.anonymized,
        skipped: rawResult.skipped,
        retention: rawResult.retention,
      },
    };
  } finally {
    await pool.end();
  }
}

interface CleanupScriptResult {
  scanned: number;
  anonymized: number;
  skipped: number;
  retention?: {
    expiredNotifications: number;
    staleRateLimits: number;
    releasedInviteClaims: number;
    scrubbedQuestions: number;
  };
}

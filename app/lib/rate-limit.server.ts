import { sql } from "drizzle-orm";

import { getRuntimeDatabase, type RuntimeDatabase } from "~/db/client.server";
import { authRateLimits } from "~/db/schema";
import { serverEnv } from "~/lib/env.server";
import { createDatabaseId } from "~/lib/ids.server";

export interface RateLimitOptions {
  key: string;
  max: number;
  windowSeconds: number;
  database?: RuntimeDatabase;
  now?: () => number;
  storage?: "database" | "memory";
  algorithm?: "fixed" | "rolling";
}

export type RateLimitDecision =
  | {
      allowed: true;
    }
  | {
      allowed: false;
      retryAfterSeconds: number;
    };

interface MemoryCounter {
  count: number;
  windowStartedAtMilliseconds: number;
}

const memoryCounters = new Map<string, MemoryCounter>();
const rollingMemoryCounters = new Map<string, number[]>();

export async function checkRateLimit(
  options: RateLimitOptions,
): Promise<RateLimitDecision> {
  const now = options.now?.() ?? Date.now();

  if (shouldUseDatabase(options)) {
    try {
      return await checkDatabaseRateLimit(options, now);
    } catch (error) {
      if (serverEnv.NODE_ENV === "production") {
        throw error;
      }
    }
  }

  return checkMemoryRateLimit(options, now);
}

export function clearMemoryRateLimits() {
  memoryCounters.clear();
  rollingMemoryCounters.clear();
}

function shouldUseDatabase(options: RateLimitOptions) {
  if (options.storage === "memory") {
    return false;
  }

  if (options.storage === "database") {
    return true;
  }

  return options.database !== undefined || serverEnv.DATABASE_URL !== undefined;
}

async function checkDatabaseRateLimit(
  options: RateLimitOptions,
  now: number,
): Promise<RateLimitDecision> {
  if (options.algorithm === "rolling") {
    return checkDatabaseRollingRateLimit(options, now);
  }

  const database = options.database ?? getRuntimeDatabase();
  const windowMilliseconds = options.windowSeconds * 1000;
  const resetBeforeMilliseconds = now - windowMilliseconds;
  const hasExpiredWindow = sql`${authRateLimits.lastRequest} <= ${resetBeforeMilliseconds}`;
  const [counter] = await database
    .insert(authRateLimits)
    .values({
      id: createDatabaseId(),
      key: options.key,
      count: 1,
      lastRequest: now,
    })
    .onConflictDoUpdate({
      target: authRateLimits.key,
      set: {
        count: sql<number>`case when ${hasExpiredWindow} then 1 else least(${authRateLimits.count} + 1, ${options.max + 1}) end`,
        lastRequest: sql<number>`case when ${hasExpiredWindow} then ${now} else ${authRateLimits.lastRequest} end`,
      },
    })
    .returning({
      count: authRateLimits.count,
      lastRequest: authRateLimits.lastRequest,
    });

  if (counter === undefined) {
    return { allowed: true };
  }

  return getRateLimitDecision({
    count: counter.count,
    windowStartedAtMilliseconds: counter.lastRequest,
    max: options.max,
    now,
    windowMilliseconds,
  });
}

async function checkDatabaseRollingRateLimit(
  options: RateLimitOptions,
  now: number,
): Promise<RateLimitDecision> {
  const database = options.database ?? getRuntimeDatabase();
  const windowMilliseconds = options.windowSeconds * 1000;
  const resetBeforeMilliseconds = now - windowMilliseconds;
  const retainedTimestamps = sql<number[]>`ARRAY(
    SELECT request_timestamp
    FROM unnest(
      COALESCE(${authRateLimits.requestTimestamps}, ARRAY[]::bigint[])
    ) AS request_timestamp
    WHERE request_timestamp > ${resetBeforeMilliseconds}
    ORDER BY request_timestamp
    LIMIT ${options.max}
  )`;
  const acceptedTimestamps = sql<number[]>`case
    when cardinality(${retainedTimestamps}) < ${options.max}
      then ${retainedTimestamps} || ARRAY[${now}::bigint]
    else ${retainedTimestamps}
  end`;
  const rollingCount = sql<number>`case
    when cardinality(${retainedTimestamps}) >= ${options.max}
      then ${options.max + 1}
    else cardinality(${acceptedTimestamps})
  end`;

  const [counter] = await database
    .insert(authRateLimits)
    .values({
      id: createDatabaseId(),
      key: options.key,
      count: 1,
      lastRequest: now,
      requestTimestamps: [now],
    })
    .onConflictDoUpdate({
      target: authRateLimits.key,
      set: {
        count: rollingCount,
        lastRequest: now,
        requestTimestamps: acceptedTimestamps,
      },
    })
    .returning({
      count: authRateLimits.count,
      oldestTimestamp: sql<string | null>`${authRateLimits.requestTimestamps}[1]`,
    });

  if ((counter?.count ?? 1) <= options.max) {
    return { allowed: true };
  }

  const oldest = parseOldestTimestamp(counter?.oldestTimestamp, now);
  return {
    allowed: false,
    retryAfterSeconds: Math.max(
      1,
      Math.ceil((oldest + windowMilliseconds - now) / 1000),
    ),
  };
}

function parseOldestTimestamp(
  value: string | number | null | undefined,
  fallback: number,
) {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === "string" && value.trim().length > 0) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }

  return fallback;
}

function checkMemoryRateLimit(options: RateLimitOptions, now: number) {
  if (options.algorithm === "rolling") {
    return checkMemoryRollingRateLimit(options, now);
  }

  const windowMilliseconds = options.windowSeconds * 1000;
  const existingCounter = memoryCounters.get(options.key);
  const nextCounter = getNextMemoryCounter({
    existingCounter,
    now,
    windowMilliseconds,
  });

  memoryCounters.set(options.key, nextCounter);

  return getRateLimitDecision({
    count: nextCounter.count,
    windowStartedAtMilliseconds: nextCounter.windowStartedAtMilliseconds,
    max: options.max,
    now,
    windowMilliseconds,
  });
}

function checkMemoryRollingRateLimit(options: RateLimitOptions, now: number) {
  const windowMilliseconds = options.windowSeconds * 1000;
  const resetBeforeMilliseconds = now - windowMilliseconds;
  const timestamps = (rollingMemoryCounters.get(options.key) ?? []).filter(
    (timestamp) => timestamp > resetBeforeMilliseconds,
  );

  if (timestamps.length >= options.max) {
    rollingMemoryCounters.set(options.key, timestamps);
    const oldest = timestamps[0] ?? now;
    return {
      allowed: false,
      retryAfterSeconds: Math.max(
        1,
        Math.ceil((oldest + windowMilliseconds - now) / 1000),
      ),
    } as const;
  }

  timestamps.push(now);
  rollingMemoryCounters.set(options.key, timestamps);
  return { allowed: true } as const;
}

function getNextMemoryCounter({
  existingCounter,
  now,
  windowMilliseconds,
}: {
  existingCounter: MemoryCounter | undefined;
  now: number;
  windowMilliseconds: number;
}) {
  if (
    existingCounter === undefined ||
    now - existingCounter.windowStartedAtMilliseconds >= windowMilliseconds
  ) {
    return {
      count: 1,
      windowStartedAtMilliseconds: now,
    };
  }

  return {
    count: Math.min(existingCounter.count + 1, Number.MAX_SAFE_INTEGER),
    windowStartedAtMilliseconds: existingCounter.windowStartedAtMilliseconds,
  };
}

function getRateLimitDecision({
  count,
  windowStartedAtMilliseconds,
  max,
  now,
  windowMilliseconds,
}: {
  count: number;
  windowStartedAtMilliseconds: number;
  max: number;
  now: number;
  windowMilliseconds: number;
}): RateLimitDecision {
  if (count <= max) {
    return { allowed: true };
  }

  return {
    allowed: false,
    retryAfterSeconds: Math.max(
      1,
      Math.ceil((windowStartedAtMilliseconds + windowMilliseconds - now) / 1000),
    ),
  };
}

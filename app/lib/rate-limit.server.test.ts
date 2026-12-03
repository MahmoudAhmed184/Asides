import { beforeEach, describe, expect, it } from "vitest";

import type { RuntimeDatabase } from "~/db/client.server";
import { checkRateLimit, clearMemoryRateLimits } from "~/lib/rate-limit.server";

describe("checkRateLimit", () => {
  beforeEach(() => {
    clearMemoryRateLimits();
  });

  it("blocks after the configured threshold", async () => {
    const options = {
      key: "test:magic-link:email",
      max: 2,
      storage: "memory" as const,
      windowSeconds: 60,
      now: () => 1_000,
    };

    await expect(checkRateLimit(options)).resolves.toEqual({ allowed: true });
    await expect(checkRateLimit(options)).resolves.toEqual({ allowed: true });
    await expect(checkRateLimit(options)).resolves.toEqual({
      allowed: false,
      retryAfterSeconds: 60,
    });
  });

  it("allows requests after the window resets", async () => {
    let now = 1_000;
    const options = {
      key: "test:reset",
      max: 1,
      storage: "memory" as const,
      windowSeconds: 60,
      now: () => now,
    };

    await checkRateLimit(options);
    now = 62_000;

    await expect(checkRateLimit(options)).resolves.toEqual({ allowed: true });
  });

  it("resets an active counter after its fixed window", async () => {
    let now = 1_000;
    const options = {
      key: "test:fixed-window",
      max: 2,
      storage: "memory" as const,
      windowSeconds: 60,
      now: () => now,
    };

    await expect(checkRateLimit(options)).resolves.toEqual({ allowed: true });
    now = 31_000;
    await expect(checkRateLimit(options)).resolves.toEqual({ allowed: true });
    now = 62_000;

    await expect(checkRateLimit(options)).resolves.toEqual({ allowed: true });
  });

  it("does not extend the window when a request is denied", async () => {
    let now = 1_000;
    const options = {
      key: "test:denied-window",
      max: 1,
      storage: "memory" as const,
      windowSeconds: 60,
      now: () => now,
    };

    await expect(checkRateLimit(options)).resolves.toEqual({ allowed: true });
    now = 31_000;
    await expect(checkRateLimit(options)).resolves.toEqual({
      allowed: false,
      retryAfterSeconds: 30,
    });
    now = 62_000;

    await expect(checkRateLimit(options)).resolves.toEqual({ allowed: true });
  });

  it("keeps the 24-hour rolling window across a fixed-window boundary", async () => {
    let now = 0;
    const options = {
      algorithm: "rolling" as const,
      key: "test:rolling-day",
      max: 2,
      storage: "memory" as const,
      windowSeconds: 60,
      now: () => now,
    };

    await expect(checkRateLimit(options)).resolves.toEqual({ allowed: true });
    now = 59_000;
    await expect(checkRateLimit(options)).resolves.toEqual({ allowed: true });
    now = 59_999;
    await expect(checkRateLimit(options)).resolves.toMatchObject({
      allowed: false,
    });

    now = 60_001;
    await expect(checkRateLimit(options)).resolves.toEqual({ allowed: true });
  });

  it("reports the oldest retained request as the rolling retry time", async () => {
    let now = 1_000;
    const options = {
      algorithm: "rolling" as const,
      key: "test:rolling-retry",
      max: 1,
      storage: "memory" as const,
      windowSeconds: 60,
      now: () => now,
    };

    await checkRateLimit(options);
    now = 31_000;
    await expect(checkRateLimit(options)).resolves.toEqual({
      allowed: false,
      retryAfterSeconds: 30,
    });
  });

  it("projects only count and oldestTimestamp in database rolling rate limits", async () => {
    let observedReturning: Record<string, unknown> | undefined;
    let row: { count: number; oldestTimestamp: string | number | null } = {
      count: 2,
      oldestTimestamp: "1000",
    };

    const database = {
      insert: () => ({
        values: () => ({
          onConflictDoUpdate: () => ({
            returning: (projection: Record<string, unknown>) => {
              observedReturning = projection;
              return Promise.resolve([row]);
            },
          }),
        }),
      }),
    } as unknown as RuntimeDatabase;

    await expect(
      checkRateLimit({
        algorithm: "rolling",
        database,
        key: "test:db-rolling",
        max: 1,
        now: () => 31_000,
        storage: "database",
        windowSeconds: 60,
      }),
    ).resolves.toEqual({
      allowed: false,
      retryAfterSeconds: 30,
    });

    expect(Object.keys(observedReturning ?? {})).toEqual([
      "count",
      "oldestTimestamp",
    ]);

    row = { count: 1, oldestTimestamp: null };
    await expect(
      checkRateLimit({
        algorithm: "rolling",
        database,
        key: "test:db-rolling",
        max: 1,
        now: () => 31_000,
        storage: "database",
        windowSeconds: 60,
      }),
    ).resolves.toEqual({ allowed: true });
  });
});

import { describe, expect, it } from "vitest";

import { checkGoogleSignInRateLimit } from "~/features/auth/services/google-sign-in-rate-limit.server";
import type { RateLimitOptions } from "~/lib/rate-limit.server";

describe("google sign-in rate limiting", () => {
  it("enforces an hourly IP limit using the authoritative client IP", async () => {
    const checks: RateLimitOptions[] = [];

    const decision = await checkGoogleSignInRateLimit({
      request: new Request("https://app.example.test/login", {
        headers: { "x-vercel-forwarded-for": "203.0.113.10" },
      }),
      rateLimit: (options) => {
        checks.push(options);
        return Promise.resolve({ allowed: true });
      },
    });

    expect(decision).toEqual({ allowed: true });
    expect(checks).toHaveLength(1);
    expect(checks[0]).toMatchObject({ max: 20, windowSeconds: 3_600 });
    expect(checks[0]?.key).toMatch(/^google-sign-in:ip:.+:hourly$/);
  });
});

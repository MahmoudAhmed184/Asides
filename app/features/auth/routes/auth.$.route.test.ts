import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockAuthHandler,
  mockCheckGoogleSignInRateLimit,
  mockCheckMagicLinkRateLimit,
} = vi.hoisted(() => ({
  mockAuthHandler: vi.fn<(request: Request) => Promise<Response>>(),
  mockCheckGoogleSignInRateLimit: vi.fn(),
  mockCheckMagicLinkRateLimit: vi.fn(),
}));

vi.mock("~/features/auth/services/auth.service.server", () => ({
  auth: {
    handler: mockAuthHandler,
  },
}));

vi.mock("~/features/auth/services/magic-link-rate-limit.server", () => ({
  checkMagicLinkRateLimit: mockCheckMagicLinkRateLimit,
}));

vi.mock("~/features/auth/services/google-sign-in-rate-limit.server", () => ({
  checkGoogleSignInRateLimit: mockCheckGoogleSignInRateLimit,
}));

import { action } from "~/features/auth/routes/auth.$.route";

describe("auth catch-all route rate limiting", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthHandler.mockResolvedValue(Response.json({ ok: true }));
    mockCheckMagicLinkRateLimit.mockResolvedValue({
      allowed: true,
      remaining: 4,
      retryAfterSeconds: 60,
    });
    mockCheckGoogleSignInRateLimit.mockResolvedValue({
      allowed: true,
      remaining: 19,
      retryAfterSeconds: 60,
    });
  });

  it("blocks direct POST /api/auth/sign-in/magic-link requests over the limit", async () => {
    mockCheckMagicLinkRateLimit.mockResolvedValueOnce({
      allowed: false,
      remaining: 0,
      retryAfterSeconds: 120,
    });

    const response = await action({
      context: {} as never,
      params: { "*": "sign-in/magic-link" },
      request: new Request("https://app.example.test/api/auth/sign-in/magic-link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: " Person@Example.com " }),
      }),
      pattern: "/api/auth/*",
      url: new URL("https://app.example.test/api/auth/sign-in/magic-link"),
    });

    expect(mockCheckMagicLinkRateLimit).toHaveBeenCalledTimes(1);
    const rateLimitCall = mockCheckMagicLinkRateLimit.mock.calls[0]?.[0] as
      | { email: string; request: Request }
      | undefined;
    expect(rateLimitCall?.email).toBe("person@example.com");
    expect(rateLimitCall?.request).toBeInstanceOf(Request);
    expect(mockAuthHandler).not.toHaveBeenCalled();
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("120");
  });

  it("blocks direct POST /api/auth/sign-in/social google requests over the limit", async () => {
    mockCheckGoogleSignInRateLimit.mockResolvedValueOnce({
      allowed: false,
      remaining: 0,
      retryAfterSeconds: 90,
    });

    const response = await action({
      context: {} as never,
      params: { "*": "sign-in/social" },
      request: new Request("https://app.example.test/api/auth/sign-in/social/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider: "google" }),
      }),
      pattern: "/api/auth/*",
      url: new URL("https://app.example.test/api/auth/sign-in/social/"),
    });

    expect(mockCheckGoogleSignInRateLimit).toHaveBeenCalledTimes(1);
    expect(mockAuthHandler).not.toHaveBeenCalled();
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("90");
  });

  it("forwards allowed direct sign-in requests with an intact JSON body", async () => {
    const response = await action({
      context: {} as never,
      params: { "*": "sign-in/magic-link" },
      request: new Request("https://app.example.test/api/auth/sign-in/magic-link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "person@example.com" }),
      }),
      pattern: "/api/auth/*",
      url: new URL("https://app.example.test/api/auth/sign-in/magic-link"),
    });

    expect(response.status).toBe(200);
    expect(mockAuthHandler).toHaveBeenCalledTimes(1);
    const forwardedRequest = mockAuthHandler.mock.calls[0]?.[0];
    expect(forwardedRequest).toBeDefined();
    await expect(forwardedRequest?.json()).resolves.toEqual({
      email: "person@example.com",
    });
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockAuthHandler, mockCheckGoogleSignInRateLimit } = vi.hoisted(() => ({
  mockAuthHandler: vi.fn<(request: Request) => Promise<Response>>(),
  mockCheckGoogleSignInRateLimit: vi.fn(),
}));

vi.mock("~/features/auth/services/auth.service.server", () => ({
  auth: {
    handler: mockAuthHandler,
  },
}));

vi.mock("~/features/auth/services/google-sign-in-rate-limit.server", () => ({
  checkGoogleSignInRateLimit: mockCheckGoogleSignInRateLimit,
}));

import { action, loader } from "~/features/auth/routes/auth.$.route";

describe("auth catch-all route rate limiting", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthHandler.mockResolvedValue(Response.json({ ok: true }));
    mockCheckGoogleSignInRateLimit.mockResolvedValue({
      allowed: true,
      remaining: 19,
      retryAfterSeconds: 60,
    });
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
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("Retry-After")).toBe("90");
  });

  it("forwards allowed direct Google sign-in requests with an intact JSON body", async () => {
    const response = await action({
      context: {} as never,
      params: { "*": "sign-in/social" },
      request: new Request("https://app.example.test/api/auth/sign-in/social", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider: "google" }),
      }),
      pattern: "/api/auth/*",
      url: new URL("https://app.example.test/api/auth/sign-in/social"),
    });

    expect(response.status).toBe(200);
    expect(mockAuthHandler).toHaveBeenCalledTimes(1);
    const forwardedRequest = mockAuthHandler.mock.calls[0]?.[0];
    expect(forwardedRequest).toBeDefined();
    await expect(forwardedRequest?.json()).resolves.toEqual({
      provider: "google",
    });
  });

  it("returns Cache-Control: no-store on /api/auth/ok health checks", async () => {
    const response = await loader({
      context: {} as never,
      params: { "*": "ok" },
      request: new Request("https://app.example.test/api/auth/ok"),
      pattern: "/api/auth/*",
      url: new URL("https://app.example.test/api/auth/ok"),
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(mockAuthHandler).not.toHaveBeenCalled();
    await expect(response.json()).resolves.toEqual({ status: "ok" });
  });

  it("returns Cache-Control: no-store on auth callback responses", async () => {
    const response = await loader({
      context: {} as never,
      params: { "*": "callback/google" },
      request: new Request("https://app.example.test/api/auth/callback/google"),
      pattern: "/api/auth/*",
      url: new URL("https://app.example.test/api/auth/callback/google"),
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("Set-Cookie")).toBeNull();
  });
});

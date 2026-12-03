import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockIsAuthorizedCronRequest, mockRunAccountDeletionCleanup } =
  vi.hoisted(() => ({
    mockIsAuthorizedCronRequest: vi.fn<(request: Request) => boolean>(),
    mockRunAccountDeletionCleanup: vi.fn(),
  }));

vi.mock("~/features/ops/services/cleanup.service.server", () => ({
  isAuthorizedCronRequest: mockIsAuthorizedCronRequest,
  runAccountDeletionCleanup: mockRunAccountDeletionCleanup,
}));

import { loader } from "~/features/ops/routes/cleanup.route";

describe("account deletion cleanup route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 with Cache-Control: no-store for unauthorized requests", async () => {
    mockIsAuthorizedCronRequest.mockReturnValue(false);

    const response = await loader({
      context: {} as never,
      params: {},
      request: new Request("https://app.example.test/api/cron/cleanup"),
      pattern: "/api/cron/cleanup",
      url: new URL("https://app.example.test/api/cron/cleanup"),
    });

    expect(response.status).toBe(401);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    await expect(response.json()).resolves.toEqual({ status: "unauthorized" });
    expect(mockRunAccountDeletionCleanup).not.toHaveBeenCalled();
  });

  it("returns 503 with Cache-Control: no-store when the database is unavailable", async () => {
    mockIsAuthorizedCronRequest.mockReturnValue(true);
    mockRunAccountDeletionCleanup.mockResolvedValue({
      status: "database_unavailable",
    });

    const response = await loader({
      context: {} as never,
      params: {},
      request: new Request("https://app.example.test/api/cron/cleanup", {
        headers: { Authorization: "Bearer secret" },
      }),
      pattern: "/api/cron/cleanup",
      url: new URL("https://app.example.test/api/cron/cleanup"),
    });

    expect(response.status).toBe(503);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    await expect(response.json()).resolves.toEqual({
      status: "database_unavailable",
    });
  });

  it("returns 200 with Cache-Control: no-store and summary counts on success", async () => {
    mockIsAuthorizedCronRequest.mockReturnValue(true);
    mockRunAccountDeletionCleanup.mockResolvedValue({
      status: "ok",
      result: {
        scanned: 2,
        anonymized: 1,
        skipped: 1,
        retention: {
          expiredNotifications: 3,
          staleRateLimits: 4,
          releasedInviteClaims: 1,
          scrubbedQuestions: 2,
        },
      },
    });

    const response = await loader({
      context: {} as never,
      params: {},
      request: new Request("https://app.example.test/api/cron/cleanup", {
        headers: { Authorization: "Bearer secret" },
      }),
      pattern: "/api/cron/cleanup",
      url: new URL("https://app.example.test/api/cron/cleanup"),
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    await expect(response.json()).resolves.toEqual({
      status: "ok",
      result: {
        scanned: 2,
        anonymized: 1,
        skipped: 1,
        retention: {
          expiredNotifications: 3,
          staleRateLimits: 4,
          releasedInviteClaims: 1,
          scrubbedQuestions: 2,
        },
      },
    });
  });
});

import { describe, expect, it } from "vitest";

import {
  isAuthorizedCronRequest,
  runAccountDeletionCleanup,
} from "~/features/ops/services/cleanup.service.server";

describe("account deletion cleanup service", () => {
  it("rejects unauthorized cron requests when CRON_SECRET is unconfigured", () => {
    expect(
      isAuthorizedCronRequest(
        new Request("https://app.example.test/api/cron/cleanup"),
      ),
    ).toBe(false);
  });

  it("reports database_unavailable when no database URL is configured", async () => {
    await expect(runAccountDeletionCleanup()).resolves.toEqual({
      status: "database_unavailable",
    });
  });
});

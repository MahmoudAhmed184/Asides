import { describe, expect, it, vi } from "vitest";

import type { IncompleteProfileSessionSummary } from "~/features/auth/services/auth.service.server";

const checkUsernameAvailabilityMock = vi.hoisted(() => vi.fn());

vi.mock(
  "~/features/profile-setup/services/profile-setup.service.server",
  () => ({
    checkUsernameAvailability: checkUsernameAvailabilityMock,
  }),
);

import { loader } from "~/features/profile-setup/routes/username-availability.route";

describe("username availability route", () => {
  it("returns 401 with private no-store caching when unauthenticated", async () => {
    checkUsernameAvailabilityMock.mockReset();

    const result = await loader({
      context: createSessionContext({ status: "anonymous" }),
      request: new Request(
        "https://app.example.com/setup/username-availability?username=alex",
      ),
    } as never);

    expect(checkUsernameAvailabilityMock).not.toHaveBeenCalled();
    expect(result.init?.status).toBe(401);
    expect(new Headers(result.init?.headers).get("Cache-Control")).toBe(
      "private, no-store",
    );
    expect(result.data).toEqual({
      availability: "invalid",
      username: "alex",
    });
  });

  it("returns availability with short private caching when authenticated", async () => {
    checkUsernameAvailabilityMock.mockReset();
    checkUsernameAvailabilityMock.mockResolvedValue("available");

    const result = await loader({
      context: createSessionContext(incompleteSession),
      request: new Request(
        "https://app.example.com/setup/username-availability?username=alex",
      ),
    } as never);

    expect(checkUsernameAvailabilityMock).toHaveBeenCalledWith("alex");
    expect(result.init?.status).toBeUndefined();
    expect(new Headers(result.init?.headers).get("Cache-Control")).toBe(
      "private, max-age=10",
    );
    expect(result.data).toEqual({
      availability: "available",
      username: "alex",
    });
  });
});

function createSessionContext(
  session: IncompleteProfileSessionSummary | { status: "anonymous" },
) {
  return {
    get: () => session,
  };
}

const incompleteSession = {
  status: "authenticated",
  user: {
    id: "user-1",
    email: "person@example.test",
    name: "Person",
    image: undefined,
  },
  profileStatus: "incomplete",
  suspensionStatus: "none",
} satisfies IncompleteProfileSessionSummary;

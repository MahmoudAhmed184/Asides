import { describe, expect, it, vi } from "vitest";

import {
  loader,
  shouldRevalidate,
} from "~/features/notifications/routes/unread-count.route";
import type { CompletedProfileSessionSummary } from "~/features/auth/services/auth.service.server";

describe("unread notification count route", () => {
  it("disables automatic route revalidation", () => {
    expect(shouldRevalidate()).toBe(false);
  });

  it("returns only the current user's unread count with conditional cache headers", async () => {
    const readUnreadNotificationCount = vi.fn().mockResolvedValue(3);
    const response = await loader(
      { context: createSessionContext(completedSession) } as never,
      readUnreadNotificationCount,
    );

    expect(readUnreadNotificationCount).toHaveBeenCalledWith({
      recipientUserId: completedSession.user.id,
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("private, no-cache");
    expect(response.headers.get("ETag")).toBeTruthy();
    await expect(response.json()).resolves.toEqual({
      profileHref: "/person",
      unreadNotificationCount: 3,
    });
  });

  it("returns 304 Not Modified when If-None-Match matches the current ETag", async () => {
    const readUnreadNotificationCount = vi.fn().mockResolvedValue(3);
    const firstResponse = await loader(
      {
        context: createSessionContext(completedSession),
        request: new Request("https://app.example.test/api/notifications/unread-count"),
      } as never,
      readUnreadNotificationCount,
    );
    const etag = firstResponse.headers.get("ETag");

    expect(etag).toBeTruthy();

    const conditionalResponse = await loader(
      {
        context: createSessionContext(completedSession),
        request: new Request("https://app.example.test/api/notifications/unread-count", {
          headers: { "If-None-Match": etag ?? "" },
        }),
      } as never,
      readUnreadNotificationCount,
    );

    expect(conditionalResponse.status).toBe(304);
    expect(conditionalResponse.headers.get("Cache-Control")).toBe(
      "private, no-cache",
    );
    expect(conditionalResponse.headers.get("ETag")).toBe(etag);
    expect(await conditionalResponse.text()).toBe("");
  });

  it("returns 200 with updated JSON when unread count changes", async () => {
    const readUnreadNotificationCount = vi
      .fn()
      .mockResolvedValueOnce(3)
      .mockResolvedValueOnce(4);
    const firstResponse = await loader(
      {
        context: createSessionContext(completedSession),
        request: new Request("https://app.example.test/api/notifications/unread-count"),
      } as never,
      readUnreadNotificationCount,
    );
    const etag = firstResponse.headers.get("ETag");

    const updatedResponse = await loader(
      {
        context: createSessionContext(completedSession),
        request: new Request("https://app.example.test/api/notifications/unread-count", {
          headers: { "If-None-Match": etag ?? "" },
        }),
      } as never,
      readUnreadNotificationCount,
    );

    expect(updatedResponse.status).toBe(200);
    expect(updatedResponse.headers.get("ETag")).not.toBe(etag);
    await expect(updatedResponse.json()).resolves.toEqual({
      profileHref: "/person",
      unreadNotificationCount: 4,
    });
  });

  it("redirects anonymous requests without reading notification data", async () => {
    const readUnreadNotificationCount = vi.fn();
    const response = await loader(
      { context: createSessionContext({ status: "anonymous" }) } as never,
      readUnreadNotificationCount,
    );

    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toBe("/login");
    expect(readUnreadNotificationCount).not.toHaveBeenCalled();
  });
});

function createSessionContext(
  session: CompletedProfileSessionSummary | { status: "anonymous" },
) {
  return {
    get: () => session,
  };
}

const completedSession = {
  status: "authenticated",
  user: {
    id: "user-1",
    email: "person@example.test",
    name: "Person",
    image: undefined,
  },
  profileStatus: "complete",
  suspensionStatus: "none",
  profile: {
    id: "profile-1",
    username: "person",
    displayName: "Person",
    avatarUrl: null,
  },
} satisfies CompletedProfileSessionSummary;

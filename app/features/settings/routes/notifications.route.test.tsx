import { describe, expect, it, vi } from "vitest";

import type { CompletedProfileSessionSummary } from "~/features/auth/services/auth.service.server";
import {
  loader,
  meta,
  shouldRevalidate,
} from "~/features/settings/routes/notifications.route";

describe("notification settings route", () => {
  it("sets a specific settings title", () => {
    expect(meta()).toEqual([{ title: "Notification settings | Asides" }]);
  });

  it("loads notification settings for completed sessions", async () => {
    const settings = {
      webPushEnabled: true,
      vapidPublicKey: "public_key",
      preferences: {
        pushQuestionsEnabled: true,
        pushAnswersEnabled: true,
        pushSocialEnabled: false,
      },
      subscriptions: [],
    };
    const loadSettings = vi.fn().mockResolvedValue(settings);

    const result = await loader(
      { context: { get: () => completedSession } } as never,
      loadSettings,
    );

    expect(loadSettings).toHaveBeenCalledWith({ session: completedSession });
    expect(result).toEqual({ settings });
  });

  it("redirects unauthenticated requests without loading settings", async () => {
    const loadSettings = vi.fn();

    const result = await loader(
      { context: { get: () => ({ status: "anonymous" }) } } as never,
      loadSettings,
    );

    expect(result).toBeInstanceOf(Response);
    expect((result as Response).status).toBe(302);
    expect(loadSettings).not.toHaveBeenCalled();
  });

  it("skips revalidation after failed mutations", () => {
    expect(
      shouldRevalidate({
        actionStatus: 400,
        defaultShouldRevalidate: true,
      } as Parameters<typeof shouldRevalidate>[0]),
    ).toBe(false);
    expect(
      shouldRevalidate({
        actionStatus: 200,
        defaultShouldRevalidate: true,
      } as Parameters<typeof shouldRevalidate>[0]),
    ).toBe(true);
  });
});

const completedSession = {
  status: "authenticated",
  profileStatus: "complete",
  suspensionStatus: "none",
  user: {
    id: "user_1",
    email: "person@example.com",
    name: "Person",
    image: undefined,
  },
  profile: {
    id: "profile_1",
    username: "person",
    displayName: "Person",
    avatarUrl: null,
  },
} satisfies CompletedProfileSessionSummary;

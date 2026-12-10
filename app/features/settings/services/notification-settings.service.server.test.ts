import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { generateVAPIDKeys } from "web-push";

import type { CompletedProfileSessionSummary } from "~/features/auth/services/auth.service.server";
import {
  DEFAULT_NOTIFICATION_PUSH_PREFERENCES,
  type PushNotificationStore,
} from "~/features/notifications/services/push-notification.server";
import {
  loadNotificationSettings,
  submitNotificationSettings,
} from "~/features/settings/services/notification-settings.service.server";

describe("notification-settings.service.server", () => {
  it("loads webPushEnabled, public key only when configured, and masked subscriptions", async () => {
    const vapidKeys = generateVAPIDKeys();
    const store = createFakeStore({
      subscriptions: [
        {
          id: "sub_1",
          userId: "user_1",
          endpoint: "https://fcm.googleapis.com/fcm/send/secret_endpoint",
          p256dh: "p256dh_secret",
          auth: "auth_secret",
          userAgentLabel: "Chrome on macOS",
          createdAt: new Date("2026-06-01T12:00:00.000Z"),
          lastUsedAt: null,
          failureCount: 0,
        },
      ],
    });

    const configured = await loadNotificationSettings({
      environment: {
        VAPID_PUBLIC_KEY: vapidKeys.publicKey,
        VAPID_PRIVATE_KEY: vapidKeys.privateKey,
        VAPID_SUBJECT: "mailto:support@asides.example",
      },
      session: completedSession,
      store,
    });

    expect(configured.webPushEnabled).toBe(true);
    expect(configured.vapidPublicKey).toBe(vapidKeys.publicKey);
    expect(configured.preferences).toEqual(DEFAULT_NOTIFICATION_PUSH_PREFERENCES);
    expect(configured.subscriptions).toEqual([
      {
        id: "sub_1",
        endpointHash: createHash("sha256")
          .update("https://fcm.googleapis.com/fcm/send/secret_endpoint")
          .digest("hex"),
        userAgentLabel: "Chrome on macOS",
        createdAt: "2026-06-01T12:00:00.000Z",
        lastUsedAt: null,
      },
    ]);
    expect(JSON.stringify(configured)).not.toContain("secret_endpoint");
    expect(JSON.stringify(configured)).not.toContain(vapidKeys.privateKey);

    const unconfigured = await loadNotificationSettings({
      environment: {
        VAPID_PUBLIC_KEY: undefined,
        VAPID_PRIVATE_KEY: undefined,
        VAPID_SUBJECT: undefined,
      },
      session: completedSession,
      store,
    });
    expect(unconfigured.webPushEnabled).toBe(false);
    expect(unconfigured.vapidPublicKey).toBeUndefined();
  });

  it("saves category preferences and removes owned devices", async () => {
    const store = createFakeStore({});
    const saveForm = new FormData();
    saveForm.set("intent", "save_preferences");
    saveForm.set("pushQuestionsEnabled", "true");
    saveForm.set("pushAnswersEnabled", "false");
    saveForm.set("pushSocialEnabled", "true");

    const saved = await submitNotificationSettings({
      formData: saveForm,
      session: completedSession,
      store,
    });

    expect(saved).toEqual({
      status: "preferences_saved",
      preferences: {
        pushQuestionsEnabled: true,
        pushAnswersEnabled: false,
        pushSocialEnabled: true,
      },
    });

    const removeForm = new FormData();
    removeForm.set("intent", "remove_device");
    removeForm.set("subscriptionId", "sub_missing");

    const missing = await submitNotificationSettings({
      formData: removeForm,
      session: completedSession,
      store,
    });
    expect(missing).toEqual({
      status: "device_not_found",
      formError: "That device subscription was already removed.",
    });
  });

  it("blocks suspended sessions from modifying notification settings", async () => {
    const store = createFakeStore({});
    const formData = new FormData();
    formData.set("intent", "save_preferences");
    formData.set("pushQuestionsEnabled", "true");
    formData.set("pushAnswersEnabled", "true");
    formData.set("pushSocialEnabled", "false");

    const result = await submitNotificationSettings({
      formData,
      session: { ...completedSession, suspensionStatus: "active" },
      store,
    });

    expect(result.status).toBe("suspended");
  });
});

function createFakeStore(initial: {
  subscriptions?: Awaited<
    ReturnType<PushNotificationStore["findSubscriptionsForUser"]>
  >;
}): PushNotificationStore {
  return {
    upsertSubscription: vi.fn(),
    deleteSubscriptionByEndpoint: vi.fn().mockResolvedValue(false),
    deleteSubscriptionById: vi.fn().mockResolvedValue(false),
    findSubscriptionsForUser: vi
      .fn()
      .mockResolvedValue(initial.subscriptions ?? []),
    findPreferencesForUser: vi.fn().mockResolvedValue(undefined),
    upsertPreferencesForUser: vi
      .fn()
      .mockImplementation(({ preferences }) => Promise.resolve(preferences)),
    countUnreadNotifications: vi.fn().mockResolvedValue(0),
    markSubscriptionUsed: vi.fn().mockResolvedValue(undefined),
    recordSubscriptionFailure: vi.fn().mockResolvedValue(undefined),
    deleteSubscriptionByInternalId: vi.fn().mockResolvedValue(undefined),
  };
}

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

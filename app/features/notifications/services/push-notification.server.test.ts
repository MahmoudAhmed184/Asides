import { randomBytes } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { generateVAPIDKeys } from "web-push";

import {
  DEFAULT_NOTIFICATION_PUSH_PREFERENCES,
  createDeclarativeWebPushPayload,
  getCoarseUserAgentLabel,
  sendWebPushNotificationForSignal,
  type NotificationPushPreferences,
  type PushNotificationStore,
  type PushSubscriptionRecord,
} from "~/features/notifications/services/push-notification.server";
import { parseServerEnv } from "~/lib/env.server";

const now = new Date("2026-06-01T12:00:00.000Z");
const vapidKeys = generateVAPIDKeys();
const configuredEnv = parseServerEnv({
  APP_URL: "https://asides.example",
  VAPID_PUBLIC_KEY: vapidKeys.publicKey,
  VAPID_PRIVATE_KEY: vapidKeys.privateKey,
  VAPID_SUBJECT: "mailto:notifications@asides.example",
});

describe("push-notification.server", () => {
  it("extracts coarse browser/OS labels without versions or device models", () => {
    expect(
      getCoarseUserAgentLabel(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/135.0.0.0 Safari/537.36",
      ),
    ).toBe("Chrome on macOS");
    expect(
      getCoarseUserAgentLabel(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.4 Mobile/15E148 Safari/604.1",
      ),
    ).toBe("Safari on iOS");
    expect(
      getCoarseUserAgentLabel(
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:136.0) Gecko/20100101 Firefox/136.0",
      ),
    ).toBe("Firefox on Windows");
    expect(
      getCoarseUserAgentLabel(
        "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/135.0.0.0 Mobile Safari/537.36 EdgA/135.0",
      ),
    ).toBe("Edge on Android");
    expect(getCoarseUserAgentLabel(null)).toBe("Browser");
  });

  it("builds Declarative Web Push payloads without PII or question content", () => {
    const questionPayload = createDeclarativeWebPushPayload({
      type: "question_received",
      appUrl: "https://asides.example/",
      unreadCount: 3,
    });
    expect(questionPayload).toEqual({
      web_push: 8030,
      notification: {
        title: "New question",
        body: "Someone sent a question to your inbox.",
        navigate: "https://asides.example/inbox",
        icon: "https://asides.example/icon-192.png",
        app_badge: "3",
      },
    });

    const answerPayload = createDeclarativeWebPushPayload({
      type: "question_answered",
      appUrl: "https://asides.example",
      unreadCount: 0,
    });
    expect(answerPayload).toEqual({
      web_push: 8030,
      notification: {
        title: "Question answered",
        body: "Your question received a new answer.",
        navigate: "https://asides.example/notifications",
        icon: "https://asides.example/icon-192.png",
      },
    });
  });

  it("skips sync signals, disabled categories, and unsubscribed users", async () => {
    const sendPush = vi.fn();
    const { store } = createMemoryPushStore({
      subscriptions: [createSubscriptionRecord("sub_1")],
      preferences: { ...DEFAULT_NOTIFICATION_PUSH_PREFERENCES },
    });

    await sendWebPushNotificationForSignal({
      environment: configuredEnv,
      now,
      sendPush,
      signal: { recipientUserId: "user_1", kind: "sync" },
      store,
    });
    await sendWebPushNotificationForSignal({
      environment: configuredEnv,
      now,
      sendPush,
      signal: {
        recipientUserId: "user_1",
        kind: "created",
        type: "answer_liked",
      },
      store,
    });

    expect(sendPush).not.toHaveBeenCalled();

    const emptyStore = createMemoryPushStore({ subscriptions: [] }).store;
    await sendWebPushNotificationForSignal({
      environment: configuredEnv,
      now,
      sendPush,
      signal: {
        recipientUserId: "user_1",
        kind: "created",
        type: "question_received",
      },
      store: emptyStore,
    });
    expect(sendPush).not.toHaveBeenCalled();
  });

  it("sends Declarative Web Push alerts and handles 410 gone and repeated failures", async () => {
    const subOk = createSubscriptionRecord("sub_ok");
    const subGone = createSubscriptionRecord("sub_gone");
    const subFlaky = createSubscriptionRecord("sub_flaky", { failureCount: 4 });
    const { state, store } = createMemoryPushStore({
      subscriptions: [subOk, subGone, subFlaky],
      unreadCount: 2,
    });
    const errorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);

    try {
      const sendPush = vi.fn((subscription: { endpoint: string }) => {
        if (subscription.endpoint === subGone.endpoint) {
          return Promise.reject(Object.assign(new Error("Gone"), { statusCode: 410 }));
        }
        if (subscription.endpoint === subFlaky.endpoint) {
          return Promise.reject(
            Object.assign(new Error("Upstream"), { statusCode: 503 }),
          );
        }
        return Promise.resolve({ statusCode: 201 });
      });

      await sendWebPushNotificationForSignal({
        environment: configuredEnv,
        now,
        sendPush,
        signal: {
          recipientUserId: "user_1",
          kind: "created",
          type: "question_received",
        },
        store,
      });

      expect(sendPush).toHaveBeenCalledTimes(3);
      const firstCall = sendPush.mock.calls[0] as unknown as [
        { endpoint: string },
        string,
        { contentEncoding: string; timeout: number },
      ];
      expect(JSON.parse(firstCall[1])).toEqual({
        web_push: 8030,
        notification: {
          title: "New question",
          body: "Someone sent a question to your inbox.",
          navigate: "https://asides.example/inbox",
          icon: "https://asides.example/icon-192.png",
          app_badge: "2",
        },
      });
      expect(firstCall[2].contentEncoding).toBe("aes128gcm");
      expect(firstCall[2].timeout).toBe(3000);

      // subOk remains with updated lastUsedAt; subGone (410) and subFlaky (5th failure) are removed.
      expect(state.subscriptions.map((s) => s.id)).toEqual(["sub_ok"]);
      expect(state.subscriptions[0]?.lastUsedAt).toEqual(now);
      expect(state.subscriptions[0]?.failureCount).toBe(0);
    } finally {
      errorSpy.mockRestore();
    }
  });
});

function createSubscriptionRecord(
  id: string,
  overrides: Partial<PushSubscriptionRecord> = {},
): PushSubscriptionRecord {
  return {
    id,
    userId: "user_1",
    endpoint: `https://fcm.googleapis.com/fcm/send/${id}`,
    p256dh: Buffer.concat([Buffer.from([0x04]), randomBytes(64)]).toString(
      "base64url",
    ),
    auth: randomBytes(16).toString("base64url"),
    userAgentLabel: "Chrome on Linux",
    createdAt: new Date("2026-05-30T12:00:00.000Z"),
    lastUsedAt: null,
    failureCount: 0,
    ...overrides,
  };
}

function createMemoryPushStore(initial: {
  subscriptions?: PushSubscriptionRecord[];
  preferences?: NotificationPushPreferences;
  unreadCount?: number;
}): {
  state: {
    subscriptions: PushSubscriptionRecord[];
    preferences: NotificationPushPreferences | undefined;
    unreadCount: number;
  };
  store: PushNotificationStore;
} {
  const state = {
    subscriptions: [...(initial.subscriptions ?? [])],
    preferences: initial.preferences,
    unreadCount: initial.unreadCount ?? 1,
  };

  const store: PushNotificationStore = {
    upsertSubscription({ id, userId, endpoint, p256dh, auth, userAgentLabel, now: at }) {
      const existing = state.subscriptions.find((s) => s.endpoint === endpoint);
      if (existing !== undefined) {
        existing.userId = userId;
        existing.p256dh = p256dh;
        existing.auth = auth;
        existing.userAgentLabel = userAgentLabel;
        existing.failureCount = 0;
        existing.lastUsedAt = null;
        return Promise.resolve({
          status: "saved",
          id: existing.id,
          userAgentLabel,
        });
      }
      if (state.subscriptions.filter((s) => s.userId === userId).length >= 10) {
        return Promise.resolve({ status: "limit_reached" });
      }
      state.subscriptions.push({
        id,
        userId,
        endpoint,
        p256dh,
        auth,
        userAgentLabel,
        createdAt: at,
        lastUsedAt: null,
        failureCount: 0,
      });
      return Promise.resolve({ status: "saved", id, userAgentLabel });
    },
    deleteSubscriptionByEndpoint({ userId, endpoint }) {
      const before = state.subscriptions.length;
      state.subscriptions = state.subscriptions.filter(
        (s) => !(s.userId === userId && s.endpoint === endpoint),
      );
      return Promise.resolve(state.subscriptions.length < before);
    },
    deleteSubscriptionById({ userId, subscriptionId }) {
      const before = state.subscriptions.length;
      state.subscriptions = state.subscriptions.filter(
        (s) => !(s.userId === userId && s.id === subscriptionId),
      );
      return Promise.resolve(state.subscriptions.length < before);
    },
    findSubscriptionsForUser(userId) {
      return Promise.resolve(
        state.subscriptions.filter((s) => s.userId === userId),
      );
    },
    findPreferencesForUser() {
      return Promise.resolve(state.preferences);
    },
    upsertPreferencesForUser({ preferences }) {
      state.preferences = preferences;
      return Promise.resolve(preferences);
    },
    countUnreadNotifications() {
      return Promise.resolve(state.unreadCount);
    },
    markSubscriptionUsed({ id, now: at }) {
      const sub = state.subscriptions.find((s) => s.id === id);
      if (sub !== undefined) {
        sub.lastUsedAt = at;
        sub.failureCount = 0;
      }
      return Promise.resolve();
    },
    recordSubscriptionFailure(id) {
      const sub = state.subscriptions.find((s) => s.id === id);
      if (sub !== undefined) {
        sub.failureCount += 1;
        if (sub.failureCount >= 5) {
          state.subscriptions = state.subscriptions.filter((s) => s.id !== id);
        }
      }
      return Promise.resolve();
    },
    deleteSubscriptionByInternalId(id) {
      state.subscriptions = state.subscriptions.filter((s) => s.id !== id);
      return Promise.resolve();
    },
  };

  return { state, store };
}

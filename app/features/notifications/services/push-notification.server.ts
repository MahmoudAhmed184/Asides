import { createHash } from "node:crypto";
import { and, desc, eq, gt, isNull, sql } from "drizzle-orm";
import { sendNotification, type PushSubscription as WebPushClientSubscription } from "web-push";

import { getRuntimeDatabase, type RuntimeDatabase } from "~/db/client.server";
import {
  notificationPreferences,
  notifications,
  pushSubscriptions,
} from "~/db/schema";
import type { NotificationType } from "~/features/notifications/services/notification.service.server";
import { isAllowedPushEndpointUrl } from "~/features/notifications/validations/push.validations.server";
import {
  isWebPushConfigured,
  serverEnv,
  type ServerEnv,
} from "~/lib/env.server";
import { createDatabaseId } from "~/lib/ids.server";

export const MAX_PUSH_SUBSCRIPTIONS_PER_USER = 10;
export const MAX_PUSH_FAILURE_COUNT = 5;
export const PUSH_SEND_TIMEOUT_MILLISECONDS = 3_000;
export const PUSH_TTL_SECONDS = 86_400;

export interface NotificationPushPreferences {
  pushQuestionsEnabled: boolean;
  pushAnswersEnabled: boolean;
  pushSocialEnabled: boolean;
}

export const DEFAULT_NOTIFICATION_PUSH_PREFERENCES: NotificationPushPreferences =
  {
    pushQuestionsEnabled: true,
    pushAnswersEnabled: true,
    pushSocialEnabled: false,
  };

export interface PushSubscriptionRecord {
  id: string;
  userId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgentLabel: string | null;
  createdAt: Date;
  lastUsedAt: Date | null;
  failureCount: number;
}

export interface PushSubscriptionSummary {
  id: string;
  endpointHash: string;
  userAgentLabel: string;
  createdAt: string;
  lastUsedAt: string | null;
}

export interface DeclarativeWebPushPayload {
  web_push: 8030;
  notification: {
    title: string;
    body: string;
    navigate: string;
    icon: string;
    app_badge?: string;
  };
}

export type RegisterPushSubscriptionResult =
  | {
      status: "saved";
      id: string;
      userAgentLabel: string;
    }
  | {
      status: "limit_reached";
    };

export interface PushNotificationStore {
  upsertSubscription(params: {
    id: string;
    userId: string;
    endpoint: string;
    p256dh: string;
    auth: string;
    userAgentLabel: string;
    now: Date;
  }): Promise<RegisterPushSubscriptionResult>;
  deleteSubscriptionByEndpoint(params: {
    userId: string;
    endpoint: string;
  }): Promise<boolean>;
  deleteSubscriptionById(params: {
    userId: string;
    subscriptionId: string;
  }): Promise<boolean>;
  findSubscriptionsForUser(userId: string): Promise<PushSubscriptionRecord[]>;
  findPreferencesForUser(
    userId: string,
  ): Promise<NotificationPushPreferences | undefined>;
  upsertPreferencesForUser(params: {
    userId: string;
    preferences: NotificationPushPreferences;
    now: Date;
  }): Promise<NotificationPushPreferences>;
  countUnreadNotifications(params: {
    userId: string;
    now: Date;
  }): Promise<number>;
  markSubscriptionUsed(params: { id: string; now: Date }): Promise<void>;
  recordSubscriptionFailure(id: string): Promise<void>;
  deleteSubscriptionByInternalId(id: string): Promise<void>;
}

export type WebPushSendFn = (
  subscription: WebPushClientSubscription,
  payload: string,
  options: {
    contentEncoding: "aes128gcm";
    TTL: number;
    urgency: "normal";
    timeout: number;
    vapidDetails: {
      subject: string;
      publicKey: string;
      privateKey: string;
    };
  },
) => Promise<unknown>;

export type WebPushEnv = Pick<
  ServerEnv,
  | "APP_URL"
  | "DATABASE_URL"
  | "VAPID_PUBLIC_KEY"
  | "VAPID_PRIVATE_KEY"
  | "VAPID_SUBJECT"
>;

export function hashPushEndpoint(endpoint: string) {
  return createHash("sha256").update(endpoint, "utf8").digest("hex");
}

export function getCoarseUserAgentLabel(userAgent: string | null) {
  if (userAgent === null || userAgent.trim().length === 0) {
    return "Browser";
  }

  const browser = detectBrowserFamily(userAgent);
  const os = detectOsFamily(userAgent);

  if (browser !== undefined && os !== undefined) {
    return `${browser} on ${os}`;
  }

  return browser ?? os ?? "Browser";
}

export function isPushEnabledForNotificationType(
  type: NotificationType,
  preferences: NotificationPushPreferences,
) {
  switch (type) {
    case "question_received":
    case "follow_up_asked":
      return preferences.pushQuestionsEnabled;
    case "question_answered":
    case "follow_up_answered":
      return preferences.pushAnswersEnabled;
    case "answer_liked":
    case "profile_followed":
      return preferences.pushSocialEnabled;
  }
}

export function createDeclarativeWebPushPayload({
  appUrl,
  type,
  unreadCount,
}: {
  type: NotificationType;
  appUrl: string;
  unreadCount?: number | undefined;
}): DeclarativeWebPushPayload {
  const baseUrl = appUrl.replace(/\/+$/, "");
  const copy = getGenericPushCopy(type);

  return {
    web_push: 8030,
    notification: {
      title: copy.title,
      body: copy.body,
      navigate: `${baseUrl}${copy.path}`,
      icon: `${baseUrl}/icon-192.png`,
      ...(unreadCount !== undefined && unreadCount > 0
        ? { app_badge: String(unreadCount) }
        : {}),
    },
  };
}

export function toPushSubscriptionSummary(
  subscription: Pick<
    PushSubscriptionRecord,
    "id" | "endpoint" | "userAgentLabel" | "createdAt" | "lastUsedAt"
  >,
): PushSubscriptionSummary {
  return {
    id: subscription.id,
    endpointHash: hashPushEndpoint(subscription.endpoint),
    userAgentLabel: subscription.userAgentLabel ?? "Browser",
    createdAt: subscription.createdAt.toISOString(),
    lastUsedAt: subscription.lastUsedAt?.toISOString() ?? null,
  };
}

export async function registerPushSubscription({
  auth,
  createId = createDatabaseId,
  endpoint,
  now = new Date(),
  p256dh,
  store = createDrizzlePushNotificationStore(),
  userAgentLabel,
  userId,
}: {
  userId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgentLabel: string;
  now?: Date;
  createId?: () => string;
  store?: PushNotificationStore;
}) {
  return store.upsertSubscription({
    id: createId(),
    userId,
    endpoint,
    p256dh,
    auth,
    userAgentLabel,
    now,
  });
}

export async function removePushSubscription({
  endpoint,
  store = createDrizzlePushNotificationStore(),
  subscriptionId,
  userId,
}: {
  userId: string;
  endpoint?: string | undefined;
  subscriptionId?: string | undefined;
  store?: PushNotificationStore;
}) {
  if (endpoint !== undefined) {
    return store.deleteSubscriptionByEndpoint({ userId, endpoint });
  }

  if (subscriptionId !== undefined) {
    return store.deleteSubscriptionById({ userId, subscriptionId });
  }

  return false;
}

export async function loadPushNotificationState({
  store = createDrizzlePushNotificationStore(),
  userId,
}: {
  userId: string;
  store?: PushNotificationStore;
}): Promise<{
  preferences: NotificationPushPreferences;
  subscriptions: PushSubscriptionSummary[];
}> {
  const [storedPreferences, subscriptions] = await Promise.all([
    store.findPreferencesForUser(userId),
    store.findSubscriptionsForUser(userId),
  ]);

  return {
    preferences: storedPreferences ?? { ...DEFAULT_NOTIFICATION_PUSH_PREFERENCES },
    subscriptions: subscriptions.map(toPushSubscriptionSummary),
  };
}

export async function saveNotificationPushPreferences({
  now = new Date(),
  preferences,
  store = createDrizzlePushNotificationStore(),
  userId,
}: {
  userId: string;
  preferences: NotificationPushPreferences;
  now?: Date;
  store?: PushNotificationStore;
}) {
  return store.upsertPreferencesForUser({ userId, preferences, now });
}

export async function sendWebPushNotificationForSignal({
  environment = serverEnv,
  now = new Date(),
  sendPush = sendNotification,
  signal,
  store,
}: {
  signal: {
    recipientUserId: string;
    kind: "created" | "sync";
    type?: NotificationType | undefined;
  };
  environment?: WebPushEnv;
  now?: Date;
  sendPush?: WebPushSendFn;
  store?: PushNotificationStore;
}) {
  if (signal.kind !== "created" || signal.type === undefined) {
    return;
  }

  if (
    !isWebPushConfigured(environment) ||
    environment.VAPID_PUBLIC_KEY === undefined ||
    environment.VAPID_PRIVATE_KEY === undefined ||
    environment.VAPID_SUBJECT === undefined
  ) {
    return;
  }

  if (store === undefined && environment.DATABASE_URL === undefined) {
    return;
  }

  const activeStore = store ?? createDrizzlePushNotificationStore();

  try {
    const subscriptions = await activeStore.findSubscriptionsForUser(
      signal.recipientUserId,
    );

    if (subscriptions.length === 0) {
      return;
    }

    const storedPreferences = await activeStore.findPreferencesForUser(
      signal.recipientUserId,
    );
    const preferences =
      storedPreferences ?? DEFAULT_NOTIFICATION_PUSH_PREFERENCES;

    if (!isPushEnabledForNotificationType(signal.type, preferences)) {
      return;
    }

    const unreadCount = await activeStore.countUnreadNotifications({
      userId: signal.recipientUserId,
      now,
    });
    const payload = JSON.stringify(
      createDeclarativeWebPushPayload({
        type: signal.type,
        appUrl: environment.APP_URL,
        unreadCount,
      }),
    );
    const vapidDetails = {
      subject: environment.VAPID_SUBJECT,
      publicKey: environment.VAPID_PUBLIC_KEY,
      privateKey: environment.VAPID_PRIVATE_KEY,
    };

    await Promise.allSettled(
      subscriptions.map(async (subscription) => {
        if (!isAllowedPushEndpointUrl(subscription.endpoint)) {
          await activeStore.deleteSubscriptionByInternalId(subscription.id);
          return;
        }

        try {
          await sendPush(
            {
              endpoint: subscription.endpoint,
              keys: {
                p256dh: subscription.p256dh,
                auth: subscription.auth,
              },
            },
            payload,
            {
              contentEncoding: "aes128gcm",
              TTL: PUSH_TTL_SECONDS,
              urgency: "normal",
              timeout: PUSH_SEND_TIMEOUT_MILLISECONDS,
              vapidDetails,
            },
          );

          await activeStore.markSubscriptionUsed({
            id: subscription.id,
            now,
          });
        } catch (error) {
          const statusCode = getWebPushStatusCode(error);

          if (statusCode === 404 || statusCode === 410) {
            await activeStore.deleteSubscriptionByInternalId(subscription.id);
          } else {
            await activeStore.recordSubscriptionFailure(subscription.id);
          }

          console.error(
            "web_push_delivery_failed",
            statusCode !== undefined ? { statusCode } : { category: "network" },
          );
        }
      }),
    );
  } catch {
    console.error("web_push_delivery_failed", { category: "store" });
  }
}

export function createDrizzlePushNotificationStore(
  database: RuntimeDatabase = getRuntimeDatabase(),
): PushNotificationStore {
  return {
    async upsertSubscription({
      auth,
      endpoint,
      id,
      now,
      p256dh,
      userAgentLabel,
      userId,
    }) {
      return database.transaction(async (transaction) => {
        const [existing] = await transaction
          .select({
            id: pushSubscriptions.id,
            userId: pushSubscriptions.userId,
          })
          .from(pushSubscriptions)
          .where(eq(pushSubscriptions.endpoint, endpoint))
          .limit(1);

        if (existing?.userId === userId) {
          await transaction
            .update(pushSubscriptions)
            .set({
              p256dh,
              auth,
              userAgentLabel,
              failureCount: 0,
              lastUsedAt: null,
            })
            .where(eq(pushSubscriptions.id, existing.id));

          return {
            status: "saved",
            id: existing.id,
            userAgentLabel,
          } satisfies RegisterPushSubscriptionResult;
        }

        const [countRow] = await transaction
          .select({ count: sql<number>`count(*)::int` })
          .from(pushSubscriptions)
          .where(eq(pushSubscriptions.userId, userId));

        if ((countRow?.count ?? 0) >= MAX_PUSH_SUBSCRIPTIONS_PER_USER) {
          return { status: "limit_reached" } satisfies RegisterPushSubscriptionResult;
        }

        if (existing !== undefined) {
          await transaction
            .update(pushSubscriptions)
            .set({
              userId,
              p256dh,
              auth,
              userAgentLabel,
              failureCount: 0,
              lastUsedAt: null,
            })
            .where(eq(pushSubscriptions.id, existing.id));

          return {
            status: "saved",
            id: existing.id,
            userAgentLabel,
          } satisfies RegisterPushSubscriptionResult;
        }

        await transaction.insert(pushSubscriptions).values({
          id,
          userId,
          endpoint,
          p256dh,
          auth,
          userAgentLabel,
          createdAt: now,
          lastUsedAt: null,
          failureCount: 0,
        });

        return {
          status: "saved",
          id,
          userAgentLabel,
        } satisfies RegisterPushSubscriptionResult;
      });
    },
    async deleteSubscriptionByEndpoint({ endpoint, userId }) {
      const deleted = await database
        .delete(pushSubscriptions)
        .where(
          and(
            eq(pushSubscriptions.userId, userId),
            eq(pushSubscriptions.endpoint, endpoint),
          ),
        )
        .returning({ id: pushSubscriptions.id });

      return deleted.length > 0;
    },
    async deleteSubscriptionById({ subscriptionId, userId }) {
      const deleted = await database
        .delete(pushSubscriptions)
        .where(
          and(
            eq(pushSubscriptions.userId, userId),
            eq(pushSubscriptions.id, subscriptionId),
          ),
        )
        .returning({ id: pushSubscriptions.id });

      return deleted.length > 0;
    },
    async findSubscriptionsForUser(userId) {
      return database
        .select({
          id: pushSubscriptions.id,
          userId: pushSubscriptions.userId,
          endpoint: pushSubscriptions.endpoint,
          p256dh: pushSubscriptions.p256dh,
          auth: pushSubscriptions.auth,
          userAgentLabel: pushSubscriptions.userAgentLabel,
          createdAt: pushSubscriptions.createdAt,
          lastUsedAt: pushSubscriptions.lastUsedAt,
          failureCount: pushSubscriptions.failureCount,
        })
        .from(pushSubscriptions)
        .where(eq(pushSubscriptions.userId, userId))
        .orderBy(desc(pushSubscriptions.createdAt));
    },
    async findPreferencesForUser(userId) {
      const [row] = await database
        .select({
          pushQuestionsEnabled: notificationPreferences.pushQuestionsEnabled,
          pushAnswersEnabled: notificationPreferences.pushAnswersEnabled,
          pushSocialEnabled: notificationPreferences.pushSocialEnabled,
        })
        .from(notificationPreferences)
        .where(eq(notificationPreferences.userId, userId))
        .limit(1);

      return row;
    },
    async upsertPreferencesForUser({ now, preferences, userId }) {
      const [row] = await database
        .insert(notificationPreferences)
        .values({
          userId,
          pushQuestionsEnabled: preferences.pushQuestionsEnabled,
          pushAnswersEnabled: preferences.pushAnswersEnabled,
          pushSocialEnabled: preferences.pushSocialEnabled,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: notificationPreferences.userId,
          set: {
            pushQuestionsEnabled: preferences.pushQuestionsEnabled,
            pushAnswersEnabled: preferences.pushAnswersEnabled,
            pushSocialEnabled: preferences.pushSocialEnabled,
            updatedAt: now,
          },
        })
        .returning({
          pushQuestionsEnabled: notificationPreferences.pushQuestionsEnabled,
          pushAnswersEnabled: notificationPreferences.pushAnswersEnabled,
          pushSocialEnabled: notificationPreferences.pushSocialEnabled,
        });

      return row ?? preferences;
    },
    async countUnreadNotifications({ now, userId }) {
      const [row] = await database
        .select({ count: sql<number>`count(*)::int` })
        .from(notifications)
        .where(
          and(
            eq(notifications.recipientUserId, userId),
            isNull(notifications.readAt),
            gt(notifications.expiresAt, now),
          ),
        );

      return row?.count ?? 0;
    },
    async markSubscriptionUsed({ id, now }) {
      await database
        .update(pushSubscriptions)
        .set({
          lastUsedAt: now,
          failureCount: 0,
        })
        .where(eq(pushSubscriptions.id, id));
    },
    async recordSubscriptionFailure(id) {
      const [updated] = await database
        .update(pushSubscriptions)
        .set({
          failureCount: sql`${pushSubscriptions.failureCount} + 1`,
        })
        .where(eq(pushSubscriptions.id, id))
        .returning({ failureCount: pushSubscriptions.failureCount });

      if (
        updated !== undefined &&
        updated.failureCount >= MAX_PUSH_FAILURE_COUNT
      ) {
        await database
          .delete(pushSubscriptions)
          .where(eq(pushSubscriptions.id, id));
      }
    },
    async deleteSubscriptionByInternalId(id) {
      await database
        .delete(pushSubscriptions)
        .where(eq(pushSubscriptions.id, id));
    },
  };
}

function getGenericPushCopy(type: NotificationType): {
  title: string;
  body: string;
  path: "/inbox" | "/notifications";
} {
  switch (type) {
    case "question_received":
      return {
        title: "New question",
        body: "Someone sent a question to your inbox.",
        path: "/inbox",
      };
    case "follow_up_asked":
      return {
        title: "New follow-up",
        body: "Someone sent a follow-up to your inbox.",
        path: "/inbox",
      };
    case "question_answered":
      return {
        title: "Question answered",
        body: "Your question received a new answer.",
        path: "/notifications",
      };
    case "follow_up_answered":
      return {
        title: "Follow-up answered",
        body: "A follow-up thread has a new reply.",
        path: "/notifications",
      };
    case "answer_liked":
      return {
        title: "New like",
        body: "Someone liked one of your answers.",
        path: "/notifications",
      };
    case "profile_followed":
      return {
        title: "New follower",
        body: "Someone followed your profile.",
        path: "/notifications",
      };
  }
}

function getWebPushStatusCode(error: unknown) {
  if (
    typeof error === "object" &&
    error !== null &&
    "statusCode" in error &&
    typeof (error as { statusCode?: unknown }).statusCode === "number"
  ) {
    return (error as { statusCode: number }).statusCode;
  }

  return undefined;
}

function detectBrowserFamily(userAgent: string) {
  if (/Edg(?:A|iOS)?\//i.test(userAgent)) {
    return "Edge";
  }

  if (/OPR\//i.test(userAgent)) {
    return "Opera";
  }

  if (/Firefox\/|FxiOS\//i.test(userAgent)) {
    return "Firefox";
  }

  if (/Chrome\/|CriOS\//i.test(userAgent)) {
    return "Chrome";
  }

  if (/Safari\//i.test(userAgent)) {
    return "Safari";
  }

  return undefined;
}

function detectOsFamily(userAgent: string) {
  if (/iPhone|iPad|iPod/i.test(userAgent)) {
    return "iOS";
  }

  if (/Android/i.test(userAgent)) {
    return "Android";
  }

  if (/Windows/i.test(userAgent)) {
    return "Windows";
  }

  if (/Mac OS X|Macintosh/i.test(userAgent)) {
    return "macOS";
  }

  if (/Linux/i.test(userAgent)) {
    return "Linux";
  }

  return undefined;
}

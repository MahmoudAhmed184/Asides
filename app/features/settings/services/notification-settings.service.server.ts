import type { ZodError } from "zod";

import type { CompletedProfileSessionSummary } from "~/features/auth/services/auth.service.server";
import {
  createDrizzlePushNotificationStore,
  loadPushNotificationState,
  removePushSubscription,
  saveNotificationPushPreferences,
  type NotificationPushPreferences,
  type PushNotificationStore,
  type PushSubscriptionSummary,
} from "~/features/notifications/services/push-notification.server";

export type { NotificationPushPreferences };
import { notificationSettingsSubmissionSchema } from "~/features/settings/validations/settings.validations";
import {
  isWebPushConfigured,
  serverEnv,
  type ServerEnv,
} from "~/lib/env.server";
import { parseFormData } from "~/lib/zod-form";

export interface NotificationSettingsViewData {
  webPushEnabled: boolean;
  vapidPublicKey: string | undefined;
  preferences: NotificationPushPreferences;
  subscriptions: PushSubscriptionSummary[];
}

export interface NotificationSettingsFieldErrors {
  intent?: string;
  subscriptionId?: string;
}

export type NotificationSettingsSubmissionResult =
  | {
      status: "preferences_saved";
      preferences: NotificationPushPreferences;
    }
  | {
      status: "device_removed";
      removedSubscriptionId: string;
    }
  | {
      status: "device_not_found";
      formError: string;
    }
  | {
      status: "invalid";
      values: NotificationPushPreferences;
      fieldErrors: NotificationSettingsFieldErrors;
      formError: string;
    }
  | {
      status: "suspended";
      values: NotificationPushPreferences;
      formError: string;
    };

const suspendedNotificationSettingsMessage =
  "Notification settings are unavailable while this account is suspended.";

export async function loadNotificationSettings({
  environment = serverEnv,
  session,
  store = createDrizzlePushNotificationStore(),
}: {
  session: CompletedProfileSessionSummary;
  store?: PushNotificationStore;
  environment?: Pick<
    ServerEnv,
    "VAPID_PUBLIC_KEY" | "VAPID_PRIVATE_KEY" | "VAPID_SUBJECT"
  >;
}): Promise<NotificationSettingsViewData> {
  const webPushEnabled = isWebPushConfigured(environment);
  const state = await loadPushNotificationState({
    store,
    userId: session.user.id,
  });

  return {
    webPushEnabled,
    vapidPublicKey: webPushEnabled ? environment.VAPID_PUBLIC_KEY : undefined,
    preferences: state.preferences,
    subscriptions: state.subscriptions,
  };
}

export async function submitNotificationSettings({
  formData,
  now = new Date(),
  session,
  store = createDrizzlePushNotificationStore(),
}: {
  formData: FormData;
  session: CompletedProfileSessionSummary;
  store?: PushNotificationStore;
  now?: Date;
}): Promise<NotificationSettingsSubmissionResult> {
  const values = getPreferenceFormValues(formData);

  if (session.suspensionStatus === "active") {
    return {
      status: "suspended",
      values,
      formError: suspendedNotificationSettingsMessage,
    };
  }

  const parsed = parseFormData(notificationSettingsSubmissionSchema, formData);

  if (!parsed.ok) {
    return {
      status: "invalid",
      values,
      fieldErrors: getNotificationSettingsFieldErrors(parsed.error),
      formError: "Check the notification settings and try again.",
    };
  }

  if (parsed.value.intent === "remove_device") {
    const removed = await removePushSubscription({
      store,
      subscriptionId: parsed.value.subscriptionId,
      userId: session.user.id,
    });

    if (!removed) {
      return {
        status: "device_not_found",
        formError: "That device subscription was already removed.",
      };
    }

    return {
      status: "device_removed",
      removedSubscriptionId: parsed.value.subscriptionId,
    };
  }

  const saved = await saveNotificationPushPreferences({
    now,
    preferences: {
      pushQuestionsEnabled: parsed.value.pushQuestionsEnabled,
      pushAnswersEnabled: parsed.value.pushAnswersEnabled,
      pushSocialEnabled: parsed.value.pushSocialEnabled,
    },
    store,
    userId: session.user.id,
  });

  return {
    status: "preferences_saved",
    preferences: saved,
  };
}

function getPreferenceFormValues(formData: FormData): NotificationPushPreferences {
  return {
    pushQuestionsEnabled: hasCheckedValue(formData, "pushQuestionsEnabled"),
    pushAnswersEnabled: hasCheckedValue(formData, "pushAnswersEnabled"),
    pushSocialEnabled: hasCheckedValue(formData, "pushSocialEnabled"),
  };
}

function hasCheckedValue(formData: FormData, key: string) {
  const value = formData.get(key);

  return (
    typeof value === "string" &&
    ["1", "true", "on", "yes"].includes(value.toLowerCase())
  );
}

function getNotificationSettingsFieldErrors(
  error: ZodError,
): NotificationSettingsFieldErrors {
  const fieldErrors: NotificationSettingsFieldErrors = {};

  for (const issue of error.issues) {
    const field = issue.path[0];

    if (field === "intent" && fieldErrors.intent === undefined) {
      fieldErrors.intent = issue.message;
    }

    if (
      field === "subscriptionId" &&
      fieldErrors.subscriptionId === undefined
    ) {
      fieldErrors.subscriptionId = issue.message;
    }
  }

  return fieldErrors;
}

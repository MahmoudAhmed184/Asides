import {
  data,
  useActionData,
  useOutletContext,
  type ShouldRevalidateFunctionArgs,
} from "react-router";

import type { Route } from "./+types/notifications.route";
import { requireCompletedProfileSessionFromContext } from "~/features/auth/services/auth.service.server";
import { NotificationSettingsForm } from "~/features/settings/components/notification-settings-form";
import {
  loadNotificationSettings,
  submitNotificationSettings,
  type NotificationSettingsSubmissionResult,
  type NotificationSettingsViewData,
} from "~/features/settings/services/notification-settings.service.server";
import type { SettingsRouteContext } from "~/features/settings/types/settings.types";
import { requireTrustedMutationOrigin } from "~/lib/request-origin.server";

interface NotificationSettingsActionData {
  notifications: NotificationSettingsSubmissionResult;
}

export async function loader(
  { context }: Route.LoaderArgs,
  loadSettings = loadNotificationSettings,
) {
  const session = requireCompletedProfileSessionFromContext(context);

  if (session instanceof Response) {
    return session;
  }

  return {
    settings: await loadSettings({ session }),
  };
}

export function shouldRevalidate({
  actionStatus,
  defaultShouldRevalidate,
}: ShouldRevalidateFunctionArgs) {
  if (actionStatus !== undefined && actionStatus >= 400) {
    return false;
  }

  return defaultShouldRevalidate;
}

export async function action(
  { context, request }: Route.ActionArgs,
  submitSettings = submitNotificationSettings,
) {
  const originResponse = requireTrustedMutationOrigin(request);

  if (originResponse !== undefined) {
    return originResponse;
  }

  const session = requireCompletedProfileSessionFromContext(context);

  if (session instanceof Response) {
    return session;
  }

  const result = await submitSettings({
    formData: await request.formData(),
    session,
  });

  return data<NotificationSettingsActionData>(
    { notifications: result },
    { status: getNotificationSettingsResponseStatus(result) },
  );
}

export function meta() {
  return [{ title: "Notification settings | Asides" }];
}

export default function NotificationSettingsRoute({
  loaderData,
}: Route.ComponentProps) {
  const actionData = useActionData<typeof action>();
  const { isSuspended } = useOutletContext<SettingsRouteContext>();

  return (
    <NotificationSettingsForm
      disabled={isSuspended}
      key={getNotificationSettingsFormKey(
        actionData?.notifications,
        loaderData.settings,
      )}
      result={actionData?.notifications}
      settings={loaderData.settings}
    />
  );
}

function getNotificationSettingsResponseStatus(
  result: NotificationSettingsSubmissionResult,
) {
  if (
    result.status === "preferences_saved" ||
    result.status === "device_removed"
  ) {
    return 200;
  }

  if (result.status === "suspended") {
    return 403;
  }

  if (result.status === "device_not_found") {
    return 404;
  }

  return 400;
}

function getNotificationSettingsFormKey(
  result: NotificationSettingsSubmissionResult | undefined,
  settings: NotificationSettingsViewData,
) {
  if (result === undefined) {
    return "loaded";
  }

  const prefs =
    result.status === "invalid" || result.status === "suspended"
      ? result.values
      : settings.preferences;

  return [
    "action",
    result.status,
    String(prefs.pushQuestionsEnabled),
    String(prefs.pushAnswersEnabled),
    String(prefs.pushSocialEnabled),
  ].join(":");
}

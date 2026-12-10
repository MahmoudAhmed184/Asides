import { CheckCheck } from "lucide-react";
import {
  data,
  redirect,
  useActionData,
  Form,
  useOutletContext,
  type ShouldRevalidateFunctionArgs,
} from "react-router";

import type { Route } from "./+types/notifications.route";
import { ActionToast } from "~/components/shared/action-toast/action-toast";
import type { AppShellData } from "~/types/app-shell-data";
import { PageHeader } from "~/components/shared/page-header/page-header";
import { PendingButton } from "~/components/shared/pending-button/pending-button";
import { ToastResultInput } from "~/components/shared/toast-result/toast-result-input";
import { wantsToastResult } from "~/components/shared/toast-result/toast-result";
import { Button } from "~/components/ui/button/button";
import { requireCompletedProfileSessionFromContext } from "~/features/auth/services/auth.service.server";
import { NotificationList } from "~/features/notifications/components/notification-list";
import { PushOptInBanner } from "~/features/notifications/components/push-opt-in-banner";
import { loadPushNotificationState } from "~/features/notifications/services/push-notification.server";
import {
  useBroadcastSyncOnSuccess,
  useRealtimeRouteData,
} from "~/features/notifications/use-realtime-route-data";
import {
  handleNotificationAction,
  loadNotifications,
  type NotificationActionResult,
} from "~/features/notifications/services/notification.service.server";
import { isThreadModalOnlySearchParamChange } from "~/features/threads/thread-modal";
import { isWebPushConfigured, serverEnv } from "~/lib/env.server";

interface NotificationsRouteActionData {
  notification: NotificationActionResult;
  quiet?: boolean;
}

export async function loader({ context }: Route.LoaderArgs) {
  const session = requireCompletedProfileSessionFromContext(context);

  if (session instanceof Response) {
    return session;
  }

  const webPushEnabled = isWebPushConfigured();
  const [page, pushState] = await Promise.all([
    loadNotifications({ session }),
    webPushEnabled
      ? loadPushNotificationState({ userId: session.user.id })
      : Promise.resolve(undefined),
  ]);

  return {
    page,
    push: {
      webPushEnabled,
      vapidPublicKey: webPushEnabled ? serverEnv.VAPID_PUBLIC_KEY : undefined,
      registeredEndpointHashes:
        pushState?.subscriptions.map(
          (subscription) => subscription.endpointHash,
        ) ?? [],
    },
  };
}

export async function action({ context, request }: Route.ActionArgs) {
  const session = requireCompletedProfileSessionFromContext(context);

  if (session instanceof Response) {
    return session;
  }

  const formData = await request.formData();
  const result = await handleNotificationAction({
    formData,
    session,
  });

  if (result.status !== "invalid") {
    if (wantsToastResult(formData)) {
      return data<NotificationsRouteActionData>({ notification: result });
    }

    if (formData.get("_quiet") === "1") {
      return data<NotificationsRouteActionData>({
        notification: result,
        quiet: true,
      });
    }

    return redirect(result.redirectTo);
  }

  return data<NotificationsRouteActionData>(
    { notification: result },
    { status: 400 },
  );
}

export function meta() {
  return [{ title: "Notifications | Asides" }];
}

export function shouldRevalidate({
  actionStatus,
  currentUrl,
  defaultShouldRevalidate,
  formAction,
  formMethod,
  nextUrl,
}: ShouldRevalidateFunctionArgs) {
  if (isThreadModalOnlySearchParamChange(currentUrl, nextUrl)) {
    return false;
  }

  if (formMethod === undefined || formMethod.toUpperCase() === "GET") {
    return defaultShouldRevalidate;
  }

  if (actionStatus !== undefined && actionStatus >= 400) {
    return false;
  }

  return isNotificationsMutation(formAction);
}

export default function NotificationsRoute({
  loaderData,
}: Route.ComponentProps) {
  const actionData = useActionData<typeof action>();
  const shell = useOutletContext<AppShellData>();
  const liveLoaderData = useRealtimeRouteData({
    href: "/notifications",
    loaderData,
  });

  useBroadcastSyncOnSuccess(
    actionData?.notification,
    actionData?.notification.status === "marked_read" ||
      actionData?.notification.status === "marked_all_read",
  );

  const unreadCount = shell.unreadNotificationCount;
  const toastCopy = getNotificationToastCopy(actionData?.notification);

  return (
    <>
      <ActionToast
        message={toastCopy.message}
        tone={toastCopy.tone}
        trigger={actionData?.notification}
      />
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
        <PageHeader
          actions={
            <div className="flex items-center gap-3">
              <span className="font-mono text-xs font-medium tabular-nums text-muted-foreground">
                {unreadCount} unread
              </span>
              {unreadCount > 0 ? (
                <Form method="post">
                  <ToastResultInput />
                  <input name="intent" type="hidden" value="mark_all_read" />
                  <PendingButton
                    pendingName="intent"
                    pendingText="Marking…"
                    pendingValue="mark_all_read"
                    size="sm"
                    type="submit"
                    variant="outline"
                  >
                    <CheckCheck data-icon="inline-start" />
                    Mark all read
                  </PendingButton>
                </Form>
              ) : (
                <Button disabled size="sm" variant="outline">
                  <CheckCheck data-icon="inline-start" />
                  Mark all read
                </Button>
              )}
            </div>
          }
          description="Items deep-link to inbox questions, public threads, or member profiles"
          title="Notifications"
        />

        <PushOptInBanner
          registeredEndpointHashes={liveLoaderData.push.registeredEndpointHashes}
          vapidPublicKey={liveLoaderData.push.vapidPublicKey}
          webPushEnabled={liveLoaderData.push.webPushEnabled}
        />

        <NotificationList notifications={liveLoaderData.page.notifications} />
      </div>
    </>
  );
}

function getNotificationToastCopy(
  result: NotificationActionResult | undefined,
): {
  message: string | undefined;
  tone: "error" | "success";
} {
  if (result === undefined) {
    return { message: undefined, tone: "success" };
  }

  if (result.status === "marked_read") {
    return { message: "Notification marked read.", tone: "success" };
  }

  if (result.status === "marked_all_read") {
    return { message: "All notifications marked read.", tone: "success" };
  }

  return { message: result.formError, tone: "error" };
}

function isNotificationsMutation(formAction: string | undefined) {
  if (formAction === undefined) {
    return false;
  }

  const pathname = formAction.startsWith("http")
    ? new URL(formAction).pathname
    : (formAction.split("?")[0] ?? "");

  return pathname === "/notifications";
}

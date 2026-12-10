import {
  Bell,
  Heart,
  Inbox,
  MessageCircle,
  PenLine,
  UserPlus,
  type LucideIcon,
} from "lucide-react";
import { Link, useFetcher, useLocation } from "react-router";

import { ActionToast } from "~/components/shared/action-toast/action-toast";
import { EmptyState } from "~/components/shared/empty-state/empty-state";
import { ToastResultInput } from "~/components/shared/toast-result/toast-result-input";
import { Button } from "~/components/ui/button/button";
import { createAnswerModalLink } from "~/features/answers/answer-modal";
import { useBroadcastSyncOnSuccess } from "~/features/notifications/use-realtime-route-data";
import { getAvatarImageSource } from "~/features/profiles/avatar-url";
import { createThreadModalLink } from "~/features/threads/thread-modal";
import { formatMediumDateTime } from "~/lib/date-format";
import { cn } from "~/lib/utils";
import type {
  NotificationActionResult,
  NotificationView,
} from "~/features/notifications/types/notifications.types";

interface NotificationListProps {
  notifications: NotificationView[];
}

const notificationIcons = {
  answer_liked: Heart,
  follow_up_answered: MessageCircle,
  follow_up_asked: Inbox,
  profile_followed: UserPlus,
  question_answered: PenLine,
  question_received: Inbox,
} as const satisfies Record<NotificationView["type"], LucideIcon>;

export function NotificationList({ notifications }: NotificationListProps) {
  if (notifications.length === 0) {
    return (
      <EmptyState
        description="Activity from answered questions, follow-ups, likes, and follows will appear here."
        icon={<Bell aria-hidden="true" />}
        title="No activity yet"
      />
    );
  }

  return (
    <section
      aria-label="Notifications"
      className="overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-card"
    >
      <div className="divide-y">
        {notifications.map((notification) => (
          <NotificationTimelineItem
            key={notification.id}
            notification={notification}
          />
        ))}
      </div>
    </section>
  );
}

function NotificationTimelineItem({
  notification,
}: {
  notification: NotificationView;
}) {
  const fetcher = useFetcher<{
    notification?: NotificationActionResult;
    quiet?: boolean;
  }>();
  const location = useLocation();

  useBroadcastSyncOnSuccess(
    fetcher.data?.notification,
    fetcher.data?.notification?.status === "marked_read",
  );

  const unread = !notification.isRead;
  const hasAction = notification.targetHref !== undefined || unread;
  const Icon = notificationIcons[notification.type];
  const toastCopy =
    fetcher.data?.quiet === true
      ? { message: undefined, tone: "success" as const }
      : getMarkReadToastCopy(fetcher.data?.notification);
  const targetLink =
    notification.targetHref === undefined
      ? undefined
      : createNotificationTargetLink({
          href: notification.targetHref,
          location,
        });

  return (
    <article className="grid grid-cols-[2.25rem_minmax(0,1fr)] gap-x-3 gap-y-2.5 px-4 py-4 sm:gap-x-4 sm:gap-y-2 sm:px-6 sm:py-5">
      <span
        className={cn(
          "mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full border",
          unread
            ? "border-primary/30 bg-primary/10 text-primary"
            : "border-border bg-surface text-muted-foreground",
        )}
      >
        <Icon aria-hidden="true" className="size-4" />
      </span>

      <div className="flex min-w-0 flex-col gap-3 sm:col-start-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="mb-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
            {unread ? (
              <span className="inline-flex items-center gap-1.5 font-mono text-xs font-medium text-primary">
                <span
                  aria-hidden="true"
                  className="size-1.5 rounded-full bg-primary"
                />
                Unread
              </span>
            ) : null}
            <time
              className="whitespace-nowrap font-mono text-xs text-muted-foreground"
              dateTime={notification.createdAt}
            >
              {formatNotificationDate(notification.createdAt)}
            </time>
          </div>
          <p className="break-words text-sm font-semibold leading-6 text-foreground">
            {getNotificationMessage(notification.type)}
          </p>
          {notification.actor === undefined ? null : (
            <Link
              className="mt-1.5 flex w-fit max-w-full items-center gap-2 text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
              to={`/${notification.actor.username}`}
            >
              <ActorAvatar actor={notification.actor} />
              <span className="min-w-0 break-words">
                {notification.actor.displayName} @{notification.actor.username}
              </span>
            </Link>
          )}
        </div>

        {hasAction ? (
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <ActionToast
              message={toastCopy.message}
              tone={toastCopy.tone}
              trigger={fetcher.data?.notification}
            />
            {unread ? (
              <fetcher.Form className="order-2 sm:order-1" method="post">
                <ToastResultInput />
                <input name="intent" type="hidden" value="mark_read" />
                <input
                  name="notificationId"
                  type="hidden"
                  value={notification.id}
                />
                <input name="redirectTo" type="hidden" value="notifications" />
                <Button
                  disabled={fetcher.state !== "idle"}
                  size="sm"
                  type="submit"
                  variant="ghost"
                >
                  Mark read
                </Button>
              </fetcher.Form>
            ) : null}
            {targetLink === undefined ? null : (
              <Button asChild className="order-1 sm:order-2" size="sm" variant="outline">
                <Link
                  id={targetLink.focusReturnId}
                  onClick={() => {
                    if (unread) {
                      markNotificationRead({ fetcher, notification });
                    }
                  }}
                  prefetch="intent"
                  to={targetLink.to}
                  {...getMaskedTargetLinkProps(targetLink)}
                >
                  {getNotificationActionLabel({
                    targetHref: notification.targetHref,
                    type: notification.type,
                  })}
                </Link>
              </Button>
            )}
          </div>
        ) : null}
      </div>
    </article>
  );
}

function markNotificationRead({
  fetcher,
  notification,
}: {
  fetcher: ReturnType<
    typeof useFetcher<{
      notification?: NotificationActionResult;
      quiet?: boolean;
    }>
  >;
  notification: NotificationView;
}) {
  const formData = new FormData();

  formData.set("_quiet", "1");
  formData.set("intent", "mark_read");
  formData.set("notificationId", notification.id);
  formData.set("redirectTo", "notifications");

  void fetcher.submit(formData, { method: "post" });
}

function createNotificationTargetLink({
  href,
  location,
}: {
  href: string;
  location: {
    hash: string;
    pathname: string;
    search: string;
  };
}) {
  const threadTarget = parsePublicThreadHref(href);

  if (threadTarget !== undefined) {
    return createThreadModalLink({
      canonicalHash: threadTarget.hash,
      location,
      threadPublicId: threadTarget.threadPublicId,
      username: threadTarget.username,
    });
  }

  const answerTarget = parseAnswerHref(href);

  if (answerTarget !== undefined) {
    return createAnswerModalLink({
      location,
      questionPublicId: answerTarget.questionPublicId,
    });
  }

  return {
    focusReturnId: undefined,
    mask: undefined,
    to: href,
  };
}

function getMaskedTargetLinkProps({
  mask,
}: ReturnType<typeof createNotificationTargetLink>) {
  if (mask === undefined) {
    return {};
  }

  return {
    defaultShouldRevalidate: false,
    mask,
    preventScrollReset: true,
  };
}

function parsePublicThreadHref(href: string) {
  if (!href.startsWith("/")) {
    return undefined;
  }

  const url = new URL(href, "https://asides.local");
  const match = /^\/([^/]+)\/a\/([^/]+)$/.exec(url.pathname);

  if (match === null) {
    return undefined;
  }

  return {
    hash: url.hash,
    threadPublicId: decodeURIComponent(match[2] ?? ""),
    username: decodeURIComponent(match[1] ?? ""),
  };
}

function parseAnswerHref(href: string) {
  if (!href.startsWith("/")) {
    return undefined;
  }

  const url = new URL(href, "https://asides.local");
  const match = /^\/answer\/([^/]+)$/.exec(url.pathname);

  if (match?.[1] === undefined) {
    return undefined;
  }

  return { questionPublicId: decodeURIComponent(match[1]) };
}

function ActorAvatar({
  actor,
}: {
  actor: NonNullable<NotificationView["actor"]>;
}) {
  if (actor.avatarUrl !== null) {
    return (
      <img
        alt=""
        className="size-6 shrink-0 rounded-full border bg-muted object-cover"
        decoding="async"
        loading="lazy"
        src={getAvatarImageSource(actor.avatarUrl)}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className="flex size-6 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-semibold text-secondary-foreground"
    >
      {actor.displayName.slice(0, 1).toUpperCase()}
    </span>
  );
}

function getNotificationMessage(type: NotificationView["type"]) {
  switch (type) {
    case "question_received":
      return "You received a new question.";
    case "question_answered":
      return "Your question was answered.";
    case "follow_up_asked":
      return "You received a follow-up.";
    case "follow_up_answered":
      return "A follow-up was answered.";
    case "answer_liked":
      return "Your answer got a new like.";
    case "profile_followed":
      return "You have a new follower.";
  }
}

function getNotificationActionLabel({
  targetHref,
  type,
}: {
  type: NotificationView["type"];
  targetHref: string | undefined;
}) {
  switch (type) {
    case "question_received":
      return targetHref === undefined || targetHref === "/filtered"
        ? "Inbox"
        : "Answer";
    case "answer_liked":
      return "Open thread";
    case "follow_up_asked":
      return "Inbox";
    case "follow_up_answered":
    case "question_answered":
      return "Open answer";
    case "profile_followed":
      return "Open profile";
  }
}

function formatNotificationDate(value: string) {
  return formatMediumDateTime(value);
}

function getMarkReadToastCopy(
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

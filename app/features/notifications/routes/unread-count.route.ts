import { createHash } from "node:crypto";

import type { Route } from "./+types/unread-count.route";

import type { UnreadNotificationCountData } from "~/types/app-shell-data";
import { requireCompletedProfileSessionFromContext } from "~/features/auth/services/auth.service.server";
import { getUnreadNotificationCount } from "~/features/notifications/services/notification.service.server";

type ReadUnreadNotificationCount = typeof getUnreadNotificationCount;

const unreadCountCacheControl = "private, no-cache";

export function shouldRevalidate() {
  return false;
}

export async function loader(
  {
    context,
    request,
  }: Pick<Route.LoaderArgs, "context"> &
    Partial<Pick<Route.LoaderArgs, "request">>,
  readUnreadNotificationCount: ReadUnreadNotificationCount =
    getUnreadNotificationCount,
) {
  const session = requireCompletedProfileSessionFromContext(context);

  if (session instanceof Response) {
    return session;
  }

  const unreadNotificationCount = await readUnreadNotificationCount({
    recipientUserId: session.user.id,
  });
  const responseData = {
    profileHref: `/${session.profile.username}`,
    unreadNotificationCount,
  } satisfies UnreadNotificationCountData;
  const etag = createUnreadCountEtag(responseData);
  const ifNoneMatch = request?.headers.get("If-None-Match") ?? null;

  if (ifNoneMatch !== null && matchesIfNoneMatch(ifNoneMatch, etag)) {
    return new Response(null, {
      status: 304,
      headers: {
        "Cache-Control": unreadCountCacheControl,
        ETag: etag,
      },
    });
  }

  return Response.json(responseData, {
    headers: {
      "Cache-Control": unreadCountCacheControl,
      ETag: etag,
    },
  });
}

function createUnreadCountEtag(data: UnreadNotificationCountData) {
  return `"${createHash("sha256").update(JSON.stringify(data)).digest("base64url")}"`;
}

function matchesIfNoneMatch(headerValue: string, etag: string) {
  const trimmed = headerValue.trim();

  if (trimmed === "*") {
    return true;
  }

  const normalizedTarget = normalizeWeakEtag(etag);

  for (const candidate of trimmed.split(",")) {
    if (normalizeWeakEtag(candidate.trim()) === normalizedTarget) {
      return true;
    }
  }

  return false;
}

function normalizeWeakEtag(etag: string) {
  return etag.startsWith("W/") ? etag.slice(2).trim() : etag;
}

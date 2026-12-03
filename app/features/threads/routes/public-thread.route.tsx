import {
  data,
  redirect,
  type ShouldRevalidateFunctionArgs,
  useRouteLoaderData,
} from "react-router";

import {
  getCurrentSessionSummaryFromContext,
  type CurrentSessionSummary,
} from "~/features/auth/services/auth.service.server";
import { appShellRouteHandle } from "~/features/app-shell/app-shell-route";
import { PublicThread } from "~/features/threads/components/public-thread";
import { loadPublicThreadPage } from "~/features/threads/queries/public-thread.queries.server";
import {
  createPublicThreadHeaders,
  createPublicThreadMeta,
} from "~/features/threads/public-thread-meta";
import { getPublicAppConfig } from "~/lib/config.server";
import { noindexHeaders } from "~/lib/response.server";
import type { loader as rootLoader } from "~/root";

import type { Route } from "./+types/public-thread.route";

export async function loader({ context, params, request }: Route.LoaderArgs) {
  const username = params.username;
  const threadPublicId = params.threadPublicId;
  const session = getCurrentSessionSummaryFromContext(context);
  const result = await loadPublicThreadPage({
    session,
    threadPublicId,
    username,
  });

  if (result.status === "redirect") {
    return redirect(`/${result.username}/a/${threadPublicId}`);
  }

  const headers = new Headers(
    result.page.status === "unavailable" ? noindexHeaders() : undefined,
  );
  applyPublicThreadCacheHeaders(headers, { request, session });

  return data(
    {
      app: getPublicAppConfig(),
      page: result.page,
    },
    {
      headers,
      status: result.responseStatus,
    },
  );
}

function applyPublicThreadCacheHeaders(
  headers: Headers,
  {
    request,
    session,
  }: {
    request: Request;
    session: CurrentSessionSummary;
  },
) {
  headers.set("Vary", "Cookie");

  if (
    session.status === "anonymous" &&
    request.headers.get("cookie") === null
  ) {
    headers.set(
      "Cache-Control",
      "public, max-age=30, stale-while-revalidate=60",
    );
    return;
  }

  headers.set("Cache-Control", "private, no-store");
}

export const handle = appShellRouteHandle;

export function headers({ loaderHeaders }: Route.HeadersArgs) {
  return createPublicThreadHeaders({
    app: getPublicAppConfig(),
    loaderHeaders,
  });
}

export function meta({ loaderData }: Route.MetaArgs) {
  return createPublicThreadMeta({
    app: loaderData.app,
    page: loaderData.page,
  });
}

export function shouldRevalidate({
  currentUrl,
  defaultShouldRevalidate,
  formAction,
  nextUrl,
}: ShouldRevalidateFunctionArgs) {
  if (formAction !== undefined) {
    return isPublicThreadRelevantAction(formAction)
      ? defaultShouldRevalidate
      : false;
  }

  if (
    currentUrl.pathname === nextUrl.pathname &&
    currentUrl.search === nextUrl.search
  ) {
    return false;
  }

  return defaultShouldRevalidate;
}

function isPublicThreadRelevantAction(formAction: string) {
  const pathname = getActionPathname(formAction);

  if (
    pathname === "/reports" ||
    pathname === "/inbox" ||
    pathname === "/filtered" ||
    pathname === "/drafts" ||
    pathname === "/notifications" ||
    pathname.startsWith("/settings/") ||
    pathname.endsWith("/questions")
  ) {
    return false;
  }

  return true;
}

function getActionPathname(formAction: string) {
  try {
    return new URL(formAction, "http://localhost").pathname;
  } catch {
    return formAction;
  }
}

export default function PublicThreadRoute({ loaderData }: Route.ComponentProps) {
  const rootData = useRouteLoaderData<typeof rootLoader>("root");

  return (
    <PublicThread
      betaNoindex={loaderData.app.betaNoindex}
      page={loaderData.page}
      shell={rootData?.shell}
    />
  );
}

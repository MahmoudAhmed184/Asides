import {
  data,
  redirect,
  type ShouldRevalidateFunctionArgs,
  useRouteLoaderData,
} from "react-router";

import { AppShell } from "~/components/layout/app-shell/app-shell-frame";
import { PublicShell } from "~/components/layout/public-shell/public-shell";
import {
  getCurrentSessionSummaryFromContext,
  type CurrentSessionSummary,
} from "~/features/auth/services/auth.service.server";
import { appShellRouteHandle } from "~/features/app-shell/app-shell-route";
import { AskComposer } from "~/features/profiles/components/ask-composer";
import { PermissionState } from "~/features/profiles/components/permission-state";
import {
  ProfileHeader,
} from "~/features/profiles/components/profile-header";
import { ProfileSideRail } from "~/features/profiles/components/profile-side-rail";
import { PublicAnswerList } from "~/features/profiles/components/public-answer-list";
import { UnavailableProfile } from "~/features/profiles/components/unavailable-profile";
import { isAnswerModalOnlySearchParamChange } from "~/features/answers/answer-modal";
import {
  decodePublicAnswerCursor,
  findPublishedAnswerPageForProfile,
} from "~/features/answers/services/answer.service.server";
import {
  clearPublicAskFlashCookieHeader,
  hasPublicAskFlashCookie,
  readPublicAskFlashFromRequest,
} from "~/features/profiles/services/ask-friction.service.server";
import {
  createPublicProfilePageData,
  resolvePublicProfile,
} from "~/features/profiles/queries/profile.queries.server";
import { getPublishedAnswerControlState } from "~/features/answers/services/published-answer-controls.service.server";
import { findPublicProfileSocialStats } from "~/features/social/services/social-data.service.server";
import {
  createPublicNoindexHeaders,
  createRobotsMetaTag,
} from "~/features/threads/public-thread-meta";
import { isThreadModalOnlySearchParamChange } from "~/features/threads/thread-modal";
import { getPublicAppConfig } from "~/lib/config.server";
import type { loader as rootLoader } from "~/root";

import type { Route } from "./+types/public-profile.route";

export async function loader({ context, params, request }: Route.LoaderArgs) {
  const username = params.username;
  const session = getCurrentSessionSummaryFromContext(context);

  const resolution = await resolvePublicProfile({ username });
  const headers = new Headers();

  if (hasPublicAskFlashCookie(request)) {
    headers.append("Set-Cookie", clearPublicAskFlashCookieHeader());
  }

  if (resolution.status === "redirect") {
    return redirect(`/${resolution.username}`);
  }

  if (resolution.status === "not_found") {
    applyPublicProfileCacheHeaders(headers, { request, session });

    return data(
      {
        app: getPublicAppConfig(),
        page: {
          status: "unavailable" as const,
          username: resolution.username,
        },
      },
      {
        headers: createPublicNoindexHeaders({
          loaderHeaders: headers,
          noindex: true,
        }),
        status: 404,
      },
    );
  }

  if (resolution.status === "unavailable") {
    applyPublicProfileCacheHeaders(headers, { request, session });

    return data(
      {
        app: getPublicAppConfig(),
        page: {
          status: "unavailable" as const,
          username: resolution.username,
        },
      },
      {
        headers: createPublicNoindexHeaders({
          loaderHeaders: headers,
          noindex: true,
        }),
      },
    );
  }

  const answerCursor = decodePublicAnswerCursor(
    new URL(request.url).searchParams.get("answers") ?? undefined,
  );
  const [answerPage, social] = await Promise.all([
    findPublishedAnswerPageForProfile({
      cursor: answerCursor,
      owner: {
        showLikeCounts: resolution.profile.showLikeCounts,
        userId: resolution.profile.userId,
      },
      profileId: resolution.profile.id,
      session,
    }),
    findPublicProfileSocialStats({
      includeCounts: resolution.profile.showFollowerCounts,
      profileId: resolution.profile.id,
      viewerProfileId: getViewerProfileId(session),
    }),
  ]);

  applyPublicProfileCacheHeaders(headers, { request, session });

  return data(
    {
      app: getPublicAppConfig(),
      page: createPublicProfilePageData({
        askFlash: readPublicAskFlashFromRequest(request, username),
        profile: resolution.profile,
        publishedAnswerControls: getPublishedAnswerControlState({
          owner: resolution.profile,
          session,
        }),
        nextAnswerCursor: answerPage.nextCursor,
        publishedAnswerCount: answerPage.totalAnswerCount,
        publishedAnswers: answerPage.answers,
        publishedReactionCount: answerPage.totalReactionCount,
        session,
        social,
      }),
    },
    { headers },
  );
}

function applyPublicProfileCacheHeaders(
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
    !hasPublicAskFlashCookie(request) &&
    request.headers.get("cookie") === null
  ) {
    headers.set(
      "Cache-Control",
      "public, max-age=15, stale-while-revalidate=30",
    );
    return;
  }

  headers.set("Cache-Control", "private, no-store");
}

function getViewerProfileId(session: CurrentSessionSummary) {
  return session.status === "authenticated" &&
    session.profileStatus === "complete"
    ? session.profile.id
    : undefined;
}

export function headers({ loaderHeaders }: Route.HeadersArgs) {
  return createPublicNoindexHeaders({
    loaderHeaders,
    noindex: getPublicAppConfig().betaNoindex,
  });
}

export const handle = appShellRouteHandle;

export function meta({ loaderData }: Route.MetaArgs) {
  const appName = loaderData.app.appName;

  if (loaderData.page.status !== "available") {
    const tags: ({ title: string } | { name: string; content: string })[] = [
      { title: `Profile unavailable | ${appName}` },
    ];
    const robotsMeta = createRobotsMetaTag(true);

    if (robotsMeta !== undefined) {
      tags.push(robotsMeta);
    }

    return tags;
  }

  const { profile, ogImageVersion } = loaderData.page;
  const title = `${profile.displayName} (@${profile.username}) | ${appName}`;
  const description =
    profile.bio ?? `Ask ${profile.displayName} a question on ${appName}.`;
  const baseUrl = loaderData.app.appUrl.replace(/\/$/, "");
  const profileUrl = `${baseUrl}/${profile.username}`;
  const ogImageUrl = `${baseUrl}/api/og/profile/${profile.username}?v=${ogImageVersion}`;
  const ogImageAlt = `${profile.displayName} (@${profile.username}) on ${appName}`;
  const tags = [
    { title },
    { name: "description", content: description },
    { property: "og:title", content: title },
    { property: "og:description", content: description },
    { property: "og:type", content: "profile" },
    { property: "og:url", content: profileUrl },
    { property: "og:image", content: ogImageUrl },
    { property: "og:image:type", content: "image/png" },
    { property: "og:image:width", content: "1200" },
    { property: "og:image:height", content: "630" },
    { property: "og:image:alt", content: ogImageAlt },
    { name: "twitter:card", content: "summary_large_image" },
    { name: "twitter:title", content: title },
    { name: "twitter:description", content: description },
    { name: "twitter:image", content: ogImageUrl },
    { name: "twitter:image:alt", content: ogImageAlt },
  ];

  const robotsMeta = createRobotsMetaTag(loaderData.app.betaNoindex);

  if (robotsMeta !== undefined) {
    tags.push(robotsMeta);
  }

  return tags;
}

export function shouldRevalidate({
  currentUrl,
  defaultShouldRevalidate,
  formAction,
  nextUrl,
}: ShouldRevalidateFunctionArgs) {
  if (formAction !== undefined) {
    return isPublicProfileRelevantAction(formAction)
      ? defaultShouldRevalidate
      : false;
  }

  if (
    isThreadModalOnlySearchParamChange(currentUrl, nextUrl) ||
    isAnswerModalOnlySearchParamChange(currentUrl, nextUrl)
  ) {
    return false;
  }

  if (
    currentUrl.pathname === nextUrl.pathname &&
    currentUrl.search === nextUrl.search
  ) {
    return false;
  }

  return defaultShouldRevalidate;
}

function isPublicProfileRelevantAction(formAction: string) {
  const pathname = getActionPathname(formAction);

  if (
    pathname === "/reports" ||
    pathname === "/inbox" ||
    pathname === "/filtered" ||
    pathname === "/drafts" ||
    pathname === "/notifications" ||
    pathname.startsWith("/settings/") ||
    pathname.endsWith("/follow-ups")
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

export default function PublicProfileRoute({
  loaderData,
}: Route.ComponentProps) {
  const rootData = useRouteLoaderData<typeof rootLoader>("root");
  const hasAppShell = rootData?.shell !== undefined;

  if (loaderData.page.status === "unavailable") {
    const content = <UnavailableProfile username={loaderData.page.username} />;

    if (hasAppShell) {
      return <AppShell>{content}</AppShell>;
    }

    return <PublicShell headerVisibility="hidden">{content}</PublicShell>;
  }

  const { page } = loaderData;
  const isOwnerView = page.publishedAnswerControls.canManage;
  const hasPinnedAnswers = page.publishedAnswers.some(
    (answer) => answer.pinPosition !== null,
  );
  const askSurface = renderAskSurface({ isOwnerView, page });
  const content = (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 sm:gap-5">
      <ProfileHeader
        backFallbackHref={hasAppShell ? "/feed" : "/"}
        betaNoindex={loaderData.app.betaNoindex}
        canReport={page.canReport}
        follow={page.follow}
        isOwnerView={isOwnerView}
        profile={page.profile}
      />
      <div
        className={
          hasPinnedAnswers
            ? "flex flex-col gap-5 sm:gap-6 lg:grid lg:grid-cols-[minmax(0,1fr)_19rem] lg:items-start"
            : "flex flex-col gap-5 sm:gap-6"
        }
      >
        {askSurface === null ? null : (
          <div className="min-w-0 lg:col-start-1">{askSurface}</div>
        )}
        {hasPinnedAnswers ? (
          <ProfileSideRail
            answers={page.publishedAnswers}
            className="lg:col-start-2 lg:row-span-2 lg:row-start-1"
            profile={page.profile}
          />
        ) : null}
        <div className="min-w-0 lg:col-start-1">
          <PublicAnswerList
            answers={page.publishedAnswers}
            canReport={page.canReport}
            controls={page.publishedAnswerControls}
            profile={page.profile}
            nextCursor={page.nextAnswerCursor}
          />
        </div>
      </div>
    </div>
  );

  if (hasAppShell) {
    return <AppShell>{content}</AppShell>;
  }

  return <PublicShell headerVisibility="hidden">{content}</PublicShell>;
}

function renderAskSurface({
  isOwnerView,
  page,
}: {
  isOwnerView: boolean;
  page: Extract<
    Route.ComponentProps["loaderData"]["page"],
    { status: "available" }
  >;
}) {
  if (page.ask.status !== "allowed") {
    return isOwnerView ? null : <PermissionState ask={page.ask} />;
  }

  return (
    <AskComposer
      ask={page.ask}
      flash={page.askFlash}
      profile={page.profile}
      timingToken={page.timingToken ?? ""}
    />
  );
}

import { MessageCircle } from "lucide-react";
import { useState } from "react";
import {
  Link,
  type ShouldRevalidateFunctionArgs,
  useLocation,
} from "react-router";

import { EditedQuestionBadge } from "~/components/shared/edited-question-badge/edited-question-badge";
import { EmptyState } from "~/components/shared/empty-state/empty-state";
import {
  HiddenQuestionPlaceholder,
  HiddenQuestionIndicator,
  HiddenQuestionVisibilityButton,
  OwnerHiddenQuestion,
} from "~/components/shared/hidden-question-placeholder";
import { ProfileIdentityLink } from "~/components/shared/profile-identity/profile-identity";
import { PageHeader } from "~/components/shared/page-header/page-header";
import { Button } from "~/components/ui/button/button";
import { isAnswerModalOnlySearchParamChange } from "~/features/answers/answer-modal";
import { requireCompletedProfileSessionFromContext } from "~/features/auth/services/auth.service.server";
import { LikeButton } from "~/features/social/components/like-button";
import {
  loadSocialFeed,
  type SocialFeedItem,
} from "~/features/social/queries/feed.queries.server";
import { decodeFeedCursor } from "~/features/social/validations/social.validations";
import {
  createThreadModalLink,
  isThreadModalOnlySearchParamChange,
} from "~/features/threads/thread-modal";
import { formatMediumDateTime } from "~/lib/date-format";

import type { Route } from "./+types/feed.route";

type FeedOwner = SocialFeedItem["owner"];
type SlimFeedItem = Omit<SocialFeedItem, "owner"> & {
  ownerUsername: string;
};

export async function loader({ context, request }: Route.LoaderArgs) {
  const session = requireCompletedProfileSessionFromContext(context);

  if (session instanceof Response) {
    return session;
  }
  const cursor = new URL(request.url).searchParams.get("cursor") ?? undefined;
  const feed = await loadSocialFeed({
    cursor: decodeFeedCursor(cursor),
    session,
  });
  const owners: Record<string, FeedOwner> = {};
  const items: SlimFeedItem[] = feed.items.map(({ owner, ...item }) => {
    owners[owner.username] ??= owner;

    return {
      ...item,
      ownerUsername: owner.username,
    };
  });

  return {
    feed: {
      owners,
      items,
      nextCursor: feed.nextCursor,
    },
  };
}

export function meta() {
  return [{ title: "Feed | Asides" }];
}

export function shouldRevalidate({
  currentUrl,
  defaultShouldRevalidate,
  formAction,
  nextUrl,
}: ShouldRevalidateFunctionArgs) {
  if (formAction !== undefined) {
    return isFeedRelevantAction(formAction) ? defaultShouldRevalidate : false;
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

function isFeedRelevantAction(formAction: string) {
  const pathname = getActionPathname(formAction);

  if (
    pathname === "/reports" ||
    pathname === "/inbox" ||
    pathname === "/filtered" ||
    pathname === "/drafts" ||
    pathname === "/notifications" ||
    pathname.startsWith("/settings/") ||
    pathname.endsWith("/questions") ||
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

export default function FeedRoute({ loaderData }: Route.ComponentProps) {
  const { feed } = loaderData;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5 sm:gap-6">
      <PageHeader
        actions={
          <span className="font-mono text-xs text-muted-foreground">
            Chronological
          </span>
        }
        description="Newest published answers from followed profiles"
        title="Feed"
      />

      {feed.items.length === 0 ? (
        <EmptyState
          description="Follow active profiles to see their published answers here."
          icon={<MessageCircle aria-hidden="true" />}
          title="No feed items yet"
        />
      ) : (
        <section aria-label="Feed items" className="flex flex-col gap-3">
          {feed.items.map((item) => {
            const owner = feed.owners[item.ownerUsername] ?? {
              username: item.ownerUsername,
              displayName: item.ownerUsername,
              avatarUrl: null,
            };

            return (
              <FeedItemArticle
                item={item}
                key={item.threadItemPublicId}
                owner={owner}
              />
            );
          })}
        </section>
      )}

      {feed.nextCursor === undefined ? null : (
        <div className="flex justify-center pt-2">
          <Button asChild variant="outline">
            <Link to={`/feed?cursor=${encodeURIComponent(feed.nextCursor)}`}>
              Load more
            </Link>
          </Button>
        </div>
      )}
    </div>
  );
}

function FeedItemArticle({
  item,
  owner,
}: {
  item: Route.ComponentProps["loaderData"]["feed"]["items"][number];
  owner: FeedOwner;
}) {
  const location = useLocation();
  const [isHiddenQuestionRevealed, setIsHiddenQuestionRevealed] =
    useState(false);
  const hasOwnerHiddenQuestion =
    item.questionTextMode === "hidden" && item.questionText !== null;
  const hasPublicHiddenQuestion =
    item.questionTextMode === "hidden" && item.questionText === null;
  const threadHref = createThreadHref({
    location,
    ownerUsername: owner.username,
    threadPublicId: item.threadPublicId,
  });

  return (
    <article className="flex flex-col gap-4 rounded-2xl border bg-card p-4 text-card-foreground shadow-card sm:gap-5 sm:p-6">
      <header className="flex items-start justify-between gap-2.5 sm:gap-3">
        <ProfileIdentityLink
          meta={
            <>
              <span aria-hidden="true">·</span>
              <time className="whitespace-nowrap" dateTime={item.publishedAt}>
                {formatDate(item.publishedAt)}
              </time>
            </>
          }
          profile={owner}
        />
        {hasOwnerHiddenQuestion ? (
          <HiddenQuestionVisibilityButton
            isRevealed={isHiddenQuestionRevealed}
            onChange={setIsHiddenQuestionRevealed}
          />
        ) : hasPublicHiddenQuestion ? (
          <HiddenQuestionIndicator />
        ) : null}
      </header>

      {item.questionText === null ? (
        <HiddenQuestionPlaceholder className="border-b border-dashed pb-4 sm:pb-5" />
      ) : (
        <div className="flex flex-col gap-2 border-b border-dashed pb-4 sm:pb-5">
          {item.questionTextMode === "hidden" ? (
            <OwnerHiddenQuestion
              direction={item.direction}
              isRevealed={isHiddenQuestionRevealed}
              text={item.questionText}
              textClassName="font-serif text-xl font-semibold italic leading-8 text-foreground"
            />
          ) : (
            <div className="flex flex-wrap items-baseline gap-2">
              <p className="min-w-0 flex-1 whitespace-pre-wrap break-words font-serif text-xl font-semibold italic leading-8 text-foreground">
                {item.questionText}
              </p>
              {item.questionTextMode === "edited" ? (
                <EditedQuestionBadge />
              ) : null}
            </div>
          )}
          {item.asker === undefined ? null : (
            <p className="text-sm leading-5 text-muted-foreground">
              Asked by{" "}
              <Link
                className="font-medium text-foreground underline-offset-4 hover:underline"
                to={`/${item.asker.username}`}
              >
                {item.asker.displayName}
                <span className="font-mono text-xs text-muted-foreground">
                  {" "}
                  @{item.asker.username}
                </span>
              </Link>
            </p>
          )}
        </div>
      )}

      <p className="whitespace-pre-wrap break-words text-base leading-7 text-foreground/85">
        {item.answerText}
      </p>

      <footer className="flex flex-wrap items-center gap-3 border-t border-dashed pt-4">
        <LikeButton like={item.like} />
        <Button asChild size="sm" variant="secondary">
          <Link
            defaultShouldRevalidate={false}
            id={threadHref.focusReturnId}
            mask={threadHref.mask}
            prefetch="intent"
            preventScrollReset
            to={threadHref.to}
          >
            <MessageCircle data-icon="inline-start" />
            Thread
          </Link>
        </Button>
      </footer>
    </article>
  );
}

function formatDate(value: string) {
  return formatMediumDateTime(value);
}

function createThreadHref({
  location,
  ownerUsername,
  threadPublicId,
}: {
  location: {
    hash: string;
    pathname: string;
    search: string;
  };
  ownerUsername: string;
  threadPublicId: string;
}) {
  return createThreadModalLink({
    location,
    threadPublicId,
    username: ownerUsername,
  });
}

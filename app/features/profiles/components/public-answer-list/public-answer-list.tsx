import { MessageCircle, Pin } from "lucide-react";
import { useState } from "react";
import { Link, useLocation } from "react-router";

import { EditedQuestionBadge } from "~/components/shared/edited-question-badge/edited-question-badge";
import { Button } from "~/components/ui/button/button";
import { EmptyState } from "~/components/shared/empty-state/empty-state";
import {
  HiddenQuestionPlaceholder,
  HiddenQuestionIndicator,
  HiddenQuestionVisibilityButton,
  OwnerHiddenQuestion,
} from "~/components/shared/hidden-question-placeholder";
import {
  ProfileIdentityLink,
  type ProfileIdentitySummary,
} from "~/components/shared/profile-identity/profile-identity";
import { PublishedAnswerActionsTrigger } from "~/features/answers/components/published-answer-actions/published-answer-actions-trigger";
import type { PublicPublishedAnswer } from "~/features/answers/types/answers.types";
import {
  hiddenPublishedAnswerControls,
  type PublishedAnswerControlState,
} from "~/features/answers/published-answer-controls";
import { LikeButton } from "~/features/social/components/like-button";
import { createThreadModalLink } from "~/features/threads/thread-modal";
import { formatMediumDateTime } from "~/lib/date-format";

interface PublicAnswerListProps {
  answers: PublicPublishedAnswer[];
  canReport?: boolean | undefined;
  controls?: PublishedAnswerControlState;
  nextCursor?: string | undefined;
  profile: ProfileIdentitySummary;
}

export function PublicAnswerList({
  answers,
  canReport = false,
  controls = hiddenPublishedAnswerControls,
  nextCursor,
  profile,
}: PublicAnswerListProps) {
  if (answers.length === 0) {
    return (
      <section
        aria-labelledby="published-answers-title"
        className="pt-2"
        id="published-answers"
      >
        <h2 className="sr-only" id="published-answers-title">
          Published answers
        </h2>
        <EmptyState
          description="Answered questions will appear here once this profile publishes them."
          title="No public answers yet"
        />
      </section>
    );
  }

  return (
    <section
      aria-labelledby="published-answers-title"
      className="flex flex-col gap-4 pt-2"
      id="published-answers"
    >
      <h2
        className="flex items-baseline gap-2.5 font-serif text-xl font-semibold tracking-[-0.015em] text-foreground"
        id="published-answers-title"
      >
        <span>Answers Feed</span>
        <span className="font-mono text-xs font-normal text-muted-foreground">
          Latest
        </span>
      </h2>
      <div className="flex flex-col gap-4">
        {answers.map((answer) => (
          <PublicAnswerArticle
            answer={answer}
            controls={controls}
            canReport={canReport}
            key={answer.publicId}
            profile={profile}
          />
        ))}
      </div>
      {nextCursor === undefined ? null : (
        <div className="flex justify-center pt-2">
          <Link
            className="inline-flex h-10 items-center justify-center rounded-full border bg-background px-5 text-sm font-semibold text-foreground transition-colors hover:bg-secondary focus-visible:outline-hidden focus-visible:ring-[3px] focus-visible:ring-ring/30"
            to={`?answers=${encodeURIComponent(nextCursor)}#published-answers`}
          >
            Older answers
          </Link>
        </div>
      )}
    </section>
  );
}

function PublicAnswerArticle({
  answer,
  canReport,
  controls,
  profile,
}: {
  answer: PublicPublishedAnswer;
  canReport: boolean;
  controls: PublishedAnswerControlState;
  profile: ProfileIdentitySummary;
}) {
  const location = useLocation();
  const [isHiddenQuestionRevealed, setIsHiddenQuestionRevealed] =
    useState(false);
  const hasOwnerHiddenQuestion =
    answer.questionTextMode === "hidden" && answer.questionText !== null;
  const hasPublicHiddenQuestion =
    answer.questionTextMode === "hidden" && answer.questionText === null;
  const threadHref = createThreadHref({
    location,
    profileUsername: profile.username,
    threadPublicId: answer.threadPublicId,
  });

  return (
    <article className="flex flex-col gap-4 rounded-2xl border bg-card p-4 text-card-foreground shadow-card sm:gap-5 sm:p-6">
      <header className="flex items-start justify-between gap-2.5 sm:gap-3">
        <ProfileIdentityLink
          meta={
            <>
              <span aria-hidden="true">·</span>
              <time className="whitespace-nowrap" dateTime={answer.publishedAt}>
                {formatDate(answer.publishedAt)}
              </time>
              {answer.pinPosition === null ? undefined : (
                <>
                  <span aria-hidden="true" className="hidden sm:inline">
                    ·
                  </span>
                  <span className="inline-flex basis-full items-center gap-1 whitespace-nowrap font-medium text-foreground sm:basis-auto">
                    <Pin aria-hidden="true" className="size-3" />
                    Pinned {answer.pinPosition}
                  </span>
                </>
              )}
            </>
          }
          profile={profile}
        />

        <div
          className="flex shrink-0 items-center gap-1"
          data-slot="answer-header-actions"
        >
          {answer.questionTextMode === "edited" ? (
            <EditedQuestionBadge
              variant={controls.canManage ? "icon" : "badge"}
            />
          ) : null}
          {hasOwnerHiddenQuestion ? (
            <HiddenQuestionVisibilityButton
              isRevealed={isHiddenQuestionRevealed}
              onChange={setIsHiddenQuestionRevealed}
            />
          ) : hasPublicHiddenQuestion ? (
            <HiddenQuestionIndicator />
          ) : null}
          <PublishedAnswerActionsTrigger
            answer={answer}
            canReport={canReport}
            controls={controls}
          />
        </div>
      </header>

      {answer.questionText === null ? (
        <div className="border-b border-dashed pb-4 sm:pb-5">
          <HiddenQuestionPlaceholder />
        </div>
      ) : (
        <div className="flex flex-col gap-2 border-b border-dashed pb-4 sm:pb-5">
          {answer.questionTextMode === "hidden" ? (
            <OwnerHiddenQuestion
              direction={answer.direction}
              isRevealed={isHiddenQuestionRevealed}
              text={answer.questionText}
              textClassName="font-serif text-xl font-semibold italic leading-8 text-foreground"
            />
          ) : (
            <p
              className="whitespace-pre-wrap break-words font-serif text-xl font-semibold italic leading-8 text-foreground"
              dir={answer.direction}
            >
              {answer.questionText}
            </p>
          )}
          {answer.asker === undefined ? undefined : (
            <p className="text-sm leading-5 text-muted-foreground">
              Asked by{" "}
              <Link
                className="font-medium text-foreground underline-offset-4 hover:underline"
                to={`/${answer.asker.username}`}
              >
                {answer.asker.displayName}
                <span className="font-mono text-xs text-muted-foreground">
                  {" "}
                  @{answer.asker.username}
                </span>
              </Link>
            </p>
          )}
        </div>
      )}

      <p className="whitespace-pre-wrap break-words text-base leading-7 text-foreground/85">
        {answer.answerText}
      </p>

      <footer className="flex flex-wrap items-center gap-3 border-t border-dashed pt-4">
        <LikeButton like={answer.like} />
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
  profileUsername,
  threadPublicId,
}: {
  location: {
    hash: string;
    pathname: string;
    search: string;
  };
  profileUsername: string;
  threadPublicId: string;
}) {
  return createThreadModalLink({
    location,
    threadPublicId,
    username: profileUsername,
  });
}

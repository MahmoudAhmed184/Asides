import { and, asc, eq, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { getRuntimeDatabase, type RuntimeDatabase } from "~/db/client.server";
import {
  authUsers,
  follows,
  likes,
  pinnedAnswers,
  profiles,
  questions,
  threadItems,
  threads,
} from "~/db/schema";
import type { AnswerQuestionIdentity } from "~/features/answers/services/answer.service.server";
import {
  getPublishedAnswerControlState,
  type PublishedAnswerControlState,
} from "~/features/answers/services/published-answer-controls.service.server";
import type { QuestionTextMode } from "~/features/answers/validations/answer.validations";
import type { CurrentSessionSummary } from "~/features/auth/services/auth.service.server";
import {
  getFollowControlState,
  getLikeControlState,
  type FollowControlState,
  type LikeControlState,
} from "~/features/social/social-controls";
import {
  getPublicThreadFollowUpState,
  type PublicThreadFollowUpState,
} from "~/features/threads/services/thread-permissions.service.server";
import { isPublicThreadItemVisible } from "~/features/threads/thread-visibility";
import type { FollowUpPermission } from "~/features/settings/validations/settings.validations";
import {
  getQuestionDirection,
  type QuestionDisplayDirection,
} from "~/lib/question-direction";

type ThreadStatus = "draft" | "published" | "unpublished" | "deleted";
type ThreadItemStatus = "draft" | "published" | "unpublished" | "deleted";
type QuestionStatus = "inbox" | "filtered" | "draft" | "answered";

export interface PublicThreadRecord {
  id: string;
  publicId: string;
  status: ThreadStatus;
  ownerProfileId: string;
  ownerUserId: string;
  ownerUsername: string;
  ownerDisplayName: string;
  ownerAvatarUrl: string | null;
  ownerIsActive: boolean;
  ownerUserDeletedAt: Date | null;
  ownerShowLikeCounts: boolean;
  anonymousQuestionsEnabled: boolean;
  followUpPermissionDefault: FollowUpPermission;
  followUpPermissionOverride: FollowUpPermission | null;
  followUpsEnabled: boolean;
  initialQuestionId: string;
  initialQuestionAskerUserId: string | null;
  publishedAt: Date | null;
}

export interface PublicThreadItemRow {
  threadItemId?: string | undefined;
  publicId: string;
  questionId: string;
  answerText: string;
  itemStatus: ThreadItemStatus;
  itemDeletedAt: Date | null;
  publishedAt: Date | null;
  createdAt: Date;
  position: number;
  pinPosition: number | null;
  questionStatus: QuestionStatus;
  questionDeletedAt: Date | null;
  questionTextMode: QuestionTextMode;
  displayQuestionText: string | null;
  originalQuestionText: string | null;
  identityMode: AnswerQuestionIdentity;
  askerDisplayName: string | null;
  askerUsername: string | null;
  askerAvatarUrl?: string | null;
  likeCount?: number | undefined;
  viewerLiked?: boolean | undefined;
}

export interface PublicThreadStore {
  findThreadByPublicId(
    threadPublicId: string,
  ): Promise<PublicThreadRecord | undefined>;
  findThreadItems(params: {
    threadId: string;
    viewerProfileId: string | undefined;
    includeLikeCounts?: boolean | undefined;
    isOwner?: boolean | undefined;
  }): Promise<PublicThreadItemRow[]>;
  isViewerFollowingProfile(params: {
    targetProfileId: string;
    viewerProfileId: string;
  }): Promise<boolean>;
}

export type PublicThreadLoadResult =
  | {
      status: "redirect";
      username: string;
    }
  | {
      status: "page";
      page: PublicThreadPageData;
      responseStatus: 200 | 404;
      /**
       * Server-only owner identifiers, kept out of `page` so nothing internal
       * reaches public payloads. Present only for available threads.
       */
      owner?: PublicThreadOwnerIdentifiers;
    };

export interface PublicThreadOwnerIdentifiers {
  profileId: string;
  username: string;
}

export type PublicThreadPageData =
  | {
      status: "available";
      profile: PublicThreadProfileView;
      thread: PublicThreadView;
      items: PublicThreadItem[];
      followUp: PublicThreadFollowUpState;
      publishedAnswerControls: PublishedAnswerControlState;
      follow: FollowControlState;
      canReport: boolean;
    }
  | {
      status: "unavailable";
      username: string;
      threadPublicId: string;
    };

export interface PublicThreadProfileView {
  username: string;
  displayName: string;
  avatarUrl: string | null;
}

export interface PublicThreadView {
  publicId: string;
  publishedAt: string;
}

export type PublicThreadItem = PublicThreadAnswerItem | PublicThreadRemovedItem;

export interface PublicThreadAnswerItem {
  type: "answer";
  publicId: string;
  answerText: string;
  publishedAt: string;
  pinPosition: number | null;
  like: LikeControlState;
  questionText?: string;
  /**
   * Disclosure mode for the public question text. Hidden mode is serialized
   * without any question wording so clients can render a safe placeholder.
   */
  questionTextMode: QuestionTextMode;
  asker?: {
    displayName: string;
    username: string;
    avatarUrl: string | null;
  };
  direction: QuestionDisplayDirection;
}

export interface PublicThreadRemovedItem {
  type: "removed";
  position: number;
}

export async function loadPublicThreadPage({
  session,
  store = createDrizzlePublicThreadStore(),
  threadPublicId,
  username,
}: {
  username: string;
  threadPublicId: string;
  session: CurrentSessionSummary;
  store?: PublicThreadStore;
}): Promise<PublicThreadLoadResult> {
  const thread = await store.findThreadByPublicId(threadPublicId);

  if (thread === undefined) {
    return unavailableThreadResult({ threadPublicId, username }, 404);
  }

  if (!isPublishedThreadAvailable(thread)) {
    return unavailableThreadResult({ threadPublicId, username }, 200);
  }

  const isOwner = isThreadOwnerSession(
    {
      profileId: thread.ownerProfileId,
      showLikeCounts: thread.ownerShowLikeCounts,
      userId: thread.ownerUserId,
    },
    session,
  );
  const [rows, isViewerFollowing] = await Promise.all([
    store.findThreadItems({
      includeLikeCounts: thread.ownerShowLikeCounts,
      isOwner,
      threadId: thread.id,
      viewerProfileId: getViewerProfileId(session),
    }),
    findViewerFollowState({
      session,
      store,
      targetProfileId: thread.ownerProfileId,
    }),
  ]);
  const initialItem = rows.find(
    (row) => row.questionId === thread.initialQuestionId,
  );

  if (
    initialItem === undefined ||
    !isPublicThreadItemVisible({
      threadStatus: thread.status,
      initialItemStatus: initialItem.itemStatus,
      initialItemDeletedAt: initialItem.itemDeletedAt,
      itemStatus: initialItem.itemStatus,
      itemDeletedAt: initialItem.itemDeletedAt,
    })
  ) {
    return unavailableThreadResult({ threadPublicId, username }, 200);
  }

  if (thread.ownerUsername !== username) {
    return {
      status: "redirect",
      username: thread.ownerUsername,
    };
  }

  return {
    status: "page",
    owner: {
      profileId: thread.ownerProfileId,
      username: thread.ownerUsername,
    },
    page: {
      status: "available",
      profile: {
        username: thread.ownerUsername,
        displayName: thread.ownerDisplayName,
        avatarUrl: thread.ownerAvatarUrl,
      },
      thread: {
        publicId: thread.publicId,
        publishedAt: (
          thread.publishedAt ??
          initialItem.publishedAt ??
          new Date(0)
        ).toISOString(),
      },
      items: createPublicThreadItems({
        initialQuestionId: thread.initialQuestionId,
        owner: {
          profileId: thread.ownerProfileId,
          showLikeCounts: thread.ownerShowLikeCounts,
          userId: thread.ownerUserId,
        },
        rows,
        session,
      }),
      followUp: getPublicThreadFollowUpState({
        actor: session,
        target: {
          status: thread.status,
          ownerIsActive: thread.ownerIsActive,
          ownerUserDeletedAt: thread.ownerUserDeletedAt,
          anonymousQuestionsEnabled: thread.anonymousQuestionsEnabled,
          followUpsEnabled: thread.followUpsEnabled,
          followUpPermissionDefault: thread.followUpPermissionDefault,
          followUpPermissionOverride: thread.followUpPermissionOverride,
          initialQuestionAskerUserId: thread.initialQuestionAskerUserId,
          publishedItemCount: rows.filter(isVisiblePublishedThreadItem).length,
        },
      }),
      publishedAnswerControls: getPublishedAnswerControlState({
        owner: {
          id: thread.ownerProfileId,
          userId: thread.ownerUserId,
        },
        session,
      }),
      canReport: canSubmitPublicReport(session),
      follow: getFollowControlState({
        isFollowing: isViewerFollowing,
        session,
        target: {
          id: thread.ownerProfileId,
          isActive: thread.ownerIsActive,
          userId: thread.ownerUserId,
          username: thread.ownerUsername,
        },
      }),
    },
    responseStatus: 200,
  };
}

function canSubmitPublicReport(session: CurrentSessionSummary) {
  return (
    session.status === "authenticated" &&
    session.profileStatus === "complete" &&
    session.suspensionStatus !== "active"
  );
}

export function createDrizzlePublicThreadStore(
  database: RuntimeDatabase = getRuntimeDatabase(),
): PublicThreadStore {
  return {
    async findThreadByPublicId(threadPublicId) {
      const initialQuestions = alias(
        questions,
        "public_thread_initial_questions",
      );
      const [thread] = await database
        .select({
          id: threads.id,
          publicId: threads.publicId,
          status: threads.status,
          ownerProfileId: threads.ownerProfileId,
          ownerUserId: profiles.userId,
          ownerUsername: profiles.username,
          ownerDisplayName: profiles.displayName,
          ownerAvatarUrl: profiles.avatarUrl,
          ownerIsActive: profiles.isActive,
          ownerUserDeletedAt: authUsers.deletedAt,
          ownerShowLikeCounts: profiles.showLikeCounts,
          anonymousQuestionsEnabled: profiles.anonymousQuestionsEnabled,
          followUpPermissionDefault: profiles.followUpPermissionDefault,
          followUpPermissionOverride: threads.followUpPermissionOverride,
          followUpsEnabled: threads.followUpsEnabled,
          initialQuestionId: threads.initialQuestionId,
          initialQuestionAskerUserId: initialQuestions.askerUserId,
          publishedAt: threads.publishedAt,
        })
        .from(threads)
        .innerJoin(profiles, eq(profiles.id, threads.ownerProfileId))
        .innerJoin(
          initialQuestions,
          eq(initialQuestions.id, threads.initialQuestionId),
        )
        .leftJoin(authUsers, eq(authUsers.id, profiles.userId))
        .where(eq(threads.publicId, threadPublicId))
        .limit(1);

      return thread;
    },
    async findThreadItems({
      includeLikeCounts = true,
      isOwner = false,
      threadId,
      viewerProfileId,
    }) {
      const askerProfiles = alias(profiles, "thread_asker_profiles");

      return database
        .select({
          publicId: threadItems.publicId,
          questionId: threadItems.questionId,
          answerText: threadItems.answerText,
          itemStatus: threadItems.status,
          itemDeletedAt: threadItems.deletedAt,
          publishedAt: threadItems.publishedAt,
          createdAt: threadItems.createdAt,
          position: threadItems.position,
          pinPosition: pinnedAnswers.position,
          questionStatus: questions.status,
          questionDeletedAt: questions.deletedAt,
          questionTextMode: threadItems.questionTextMode,
          displayQuestionText: sql<string | null>`case when ${threadItems.questionTextMode} = 'hidden' then null else ${threadItems.displayQuestionText} end`,
          originalQuestionText: isOwner
            ? sql<string | null>`case when ${threadItems.questionTextMode} = 'hidden' then ${questions.originalText} else null end`
            : sql<string | null>`null`,
          identityMode: questions.identityMode,
          askerDisplayName: askerProfiles.displayName,
          askerUsername: askerProfiles.username,
          askerAvatarUrl: askerProfiles.avatarUrl,
          likeCount: includeLikeCounts
            ? sql<number>`coalesce((select count(*)::int from ${likes} where ${likes.threadItemId} = ${threadItems.id}), 0)`
            : sql<number>`0`,
          viewerLiked:
            viewerProfileId === undefined
              ? sql<boolean>`false`
              : sql<boolean>`exists(select 1 from ${likes} where ${likes.threadItemId} = ${threadItems.id} and ${likes.profileId} = ${viewerProfileId})`,
        })
        .from(threadItems)
        .innerJoin(threads, eq(threads.id, threadItems.threadId))
        .innerJoin(questions, eq(questions.id, threadItems.questionId))
        .leftJoin(
          askerProfiles,
          and(
            eq(questions.identityMode, "account_attributed"),
            eq(askerProfiles.id, questions.askerProfileId),
          ),
        )
        .leftJoin(
          pinnedAnswers,
          and(
            eq(pinnedAnswers.profileId, threads.ownerProfileId),
            eq(pinnedAnswers.threadItemId, threadItems.id),
          ),
        )
        .where(eq(threadItems.threadId, threadId))
        .orderBy(asc(threadItems.position), asc(threadItems.createdAt));
    },
    async isViewerFollowingProfile({ targetProfileId, viewerProfileId }) {
      const [follow] = await database
        .select({ followedProfileId: follows.followedProfileId })
        .from(follows)
        .where(
          and(
            eq(follows.followerProfileId, viewerProfileId),
            eq(follows.followedProfileId, targetProfileId),
          ),
        )
        .limit(1);

      return follow !== undefined;
    },
  };
}

export function createPublicThreadItems({
  owner = anonymousThreadOwner,
  initialQuestionId,
  rows,
  session = anonymousSession,
}: {
  initialQuestionId: string;
  rows: PublicThreadItemRow[];
  owner?: PublicThreadItemOwner | undefined;
  session?: CurrentSessionSummary | undefined;
}): PublicThreadItem[] {
  const sortedRows = [...rows].sort(compareThreadItemRows);

  return sortedRows.flatMap((row, index): PublicThreadItem[] => {
    if (isVisiblePublishedThreadItem(row)) {
      return [toPublicThreadAnswerItem({ owner, row, session })];
    }

    if (
      shouldShowRemovedMarker({ index, initialQuestionId, rows: sortedRows })
    ) {
      return [
        {
          type: "removed" as const,
          position: row.position,
        },
      ];
    }

    return [];
  });
}

function unavailableThreadResult(
  page: {
    username: string;
    threadPublicId: string;
  },
  responseStatus: 200 | 404,
): PublicThreadLoadResult {
  return {
    status: "page",
    page: {
      status: "unavailable",
      username: page.username,
      threadPublicId: page.threadPublicId,
    },
    responseStatus,
  };
}

function isPublishedThreadAvailable(thread: PublicThreadRecord) {
  return (
    thread.status === "published" &&
    thread.ownerIsActive &&
    thread.ownerUserDeletedAt === null
  );
}

interface PublicThreadItemOwner {
  profileId: string;
  userId: string;
  showLikeCounts: boolean;
}

function toPublicThreadAnswerItem({
  owner,
  row,
  session,
}: {
  owner: PublicThreadItemOwner;
  row: PublicThreadItemRow;
  session: CurrentSessionSummary;
}): PublicThreadAnswerItem {
  const questionText = getThreadQuestionText({ owner, row, session });

  return {
    type: "answer",
    publicId: row.publicId,
    answerText: row.answerText,
    publishedAt: (row.publishedAt ?? new Date(0)).toISOString(),
    pinPosition: row.pinPosition,
    questionTextMode: row.questionTextMode,
    like: getLikeControlState({
      count: owner.showLikeCounts ? (row.likeCount ?? 0) : undefined,
      isLiked: row.viewerLiked ?? false,
      session,
      target: {
        ownerProfileId: owner.profileId,
        ownerUserId: owner.userId,
        threadItemPublicId: row.publicId,
      },
    }),
    ...(questionText === undefined ? {} : { questionText }),
    direction: getQuestionDirection(questionText ?? ""),
    ...getPublicAsker(row, questionText),
  };
}

function getPublicAsker(
  row: PublicThreadItemRow,
  questionText: string | undefined,
) {
  if (
    questionText === undefined ||
    row.identityMode !== "account_attributed" ||
    row.askerDisplayName === null ||
    row.askerUsername === null
  ) {
    return {};
  }

  return {
    asker: {
      displayName: row.askerDisplayName,
      username: row.askerUsername,
      avatarUrl: row.askerAvatarUrl ?? null,
    },
  };
}

async function findViewerFollowState({
  session,
  store,
  targetProfileId,
}: {
  session: CurrentSessionSummary;
  store: PublicThreadStore;
  targetProfileId: string;
}) {
  const viewerProfileId = getViewerProfileId(session);

  if (viewerProfileId === undefined || viewerProfileId === targetProfileId) {
    return false;
  }

  return store.isViewerFollowingProfile({
    targetProfileId,
    viewerProfileId,
  });
}

function getViewerProfileId(session: CurrentSessionSummary) {
  return session.status === "authenticated" &&
    session.profileStatus === "complete"
    ? session.profile.id
    : undefined;
}

function getThreadQuestionText({
  owner,
  row,
  session,
}: {
  owner: PublicThreadItemOwner;
  row: PublicThreadItemRow;
  session: CurrentSessionSummary;
}) {
  if (row.questionDeletedAt !== null || row.questionStatus !== "answered") {
    return undefined;
  }

  if (row.questionTextMode === "hidden") {
    return isThreadOwnerSession(owner, session)
      ? (row.originalQuestionText ?? undefined)
      : undefined;
  }

  return row.displayQuestionText ?? undefined;
}

function isThreadOwnerSession(
  owner: PublicThreadItemOwner,
  session: CurrentSessionSummary,
) {
  return (
    session.status === "authenticated" &&
    session.profileStatus === "complete" &&
    session.profile.id === owner.profileId &&
    session.user.id === owner.userId
  );
}

function shouldShowRemovedMarker({
  index,
  initialQuestionId,
  rows,
}: {
  index: number;
  initialQuestionId: string;
  rows: PublicThreadItemRow[];
}) {
  const row = rows[index];

  return (
    row !== undefined &&
    row.questionId !== initialQuestionId &&
    isRemovedPublishedThreadItem(row) &&
    rows.slice(index + 1).some(isVisiblePublishedThreadItem)
  );
}

function isVisiblePublishedThreadItem(row: PublicThreadItemRow) {
  return row.itemStatus === "published" && row.itemDeletedAt === null;
}

function isRemovedPublishedThreadItem(row: PublicThreadItemRow) {
  return (
    row.itemStatus === "unpublished" ||
    row.itemStatus === "deleted" ||
    (row.itemStatus === "published" && row.itemDeletedAt !== null)
  );
}

function compareThreadItemRows(
  left: PublicThreadItemRow,
  right: PublicThreadItemRow,
) {
  const positionOrder = left.position - right.position;

  if (positionOrder !== 0) {
    return positionOrder;
  }

  return left.createdAt.getTime() - right.createdAt.getTime();
}

const anonymousSession = {
  status: "anonymous",
} satisfies CurrentSessionSummary;

const anonymousThreadOwner = {
  profileId: "",
  userId: "",
  showLikeCounts: false,
} satisfies PublicThreadItemOwner;

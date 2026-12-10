import { describe, expect, it } from "vitest";

import type { CompletedProfileSessionSummary } from "~/features/auth/services/auth.service.server";
import type { RealtimeNotificationPublisher } from "~/features/notifications/services/realtime-publisher.server";
import {
  handleFollowAction,
  type FollowActionStore,
  type FollowMutationParams,
  type FollowTargetProfile,
} from "~/features/social/services/follow.service.server";
import { shouldRevalidate as shouldRevalidateFeed } from "~/features/social/routes/feed.route";
import {
  loadSocialFeed,
  type SocialFeedRow,
  type SocialFeedStore,
} from "~/features/social/queries/feed.queries.server";
import { isPublicThreadItemVisible } from "~/features/threads/thread-visibility";
import {
  handleLikeAction,
  type LikeActionStore,
  type LikeMutationParams,
  type LikeableAnswer,
} from "~/features/social/services/like.service.server";
import {
  decodeFeedCursor,
  type FeedCursor,
} from "~/features/social/validations/social.validations";
import type {
  RateLimitDecision,
  RateLimitOptions,
} from "~/lib/rate-limit.server";

const now = new Date("2026-05-31T12:00:00.000Z");

describe("like actions", () => {
  it("likes and unlikes idempotently with one durable first-like notification", async () => {
    const likes = createLikeStore();

    await expect(submitLike({ store: likes.store })).resolves.toMatchObject({
      status: "liked",
      notificationCreated: true,
    });
    await expect(submitLike({ store: likes.store })).resolves.toMatchObject({
      status: "liked",
      notificationCreated: false,
    });
    await expect(
      submitLike({ intent: "unlike", store: likes.store }),
    ).resolves.toMatchObject({ status: "unliked" });
    await expect(
      submitLike({ intent: "unlike", store: likes.store }),
    ).resolves.toMatchObject({ status: "unliked" });
    await expect(submitLike({ store: likes.store })).resolves.toMatchObject({
      status: "liked",
      notificationCreated: false,
    });

    expect(likes.likeKeys()).toEqual(["profile_actor:item_1"]);
    expect(likes.notifications).toEqual([
      {
        actorUserId: "user_actor",
        ownerUserId: "user_owner",
        threadItemId: "item_1",
      },
    ]);
  });

  it("emits answer_liked and profile_followed realtime signals only when notifications are created", async () => {
    const signals: Parameters<RealtimeNotificationPublisher>[0][] = [];
    const likes = createLikeStore();
    const follows = createFollowStore();

    await submitLike({
      publishRealtime: (signal) => signals.push(signal),
      store: likes.store,
    });
    await submitLike({
      publishRealtime: (signal) => signals.push(signal),
      store: likes.store,
    });
    await submitFollow({
      publishRealtime: (signal) => signals.push(signal),
      store: follows.store,
    });
    await submitFollow({
      publishRealtime: (signal) => signals.push(signal),
      store: follows.store,
    });

    expect(signals).toEqual([
      {
        recipientUserId: "user_owner",
        kind: "created",
        type: "answer_liked",
      },
      {
        recipientUserId: "user_target",
        kind: "created",
        type: "profile_followed",
      },
    ]);
  });

  it("denies own, suspended, blocked, and unavailable answer likes", async () => {
    const own = createLikeStore({
      answers: [
        createLikeableAnswer({
          ownerProfileId: "profile_actor",
          ownerUserId: "user_actor",
        }),
      ],
    });
    await expect(submitLike({ store: own.store })).resolves.toMatchObject({
      status: "denied",
      reason: "own_answer",
    });

    const suspended = createLikeStore();
    await expect(
      submitLike({
        session: { ...completedSession, suspensionStatus: "active" },
        store: suspended.store,
      }),
    ).resolves.toMatchObject({ status: "denied", reason: "suspended" });

    const blocked = createLikeStore({
      blockedOwnerProfileIds: ["profile_owner"],
    });
    await expect(submitLike({ store: blocked.store })).resolves.toMatchObject({
      status: "denied",
      reason: "blocked",
    });

    for (const answer of [
      createLikeableAnswer({ itemStatus: "unpublished" }),
      createLikeableAnswer({ initialItemStatus: "unpublished" }),
      createLikeableAnswer({ itemDeletedAt: now }),
      createLikeableAnswer({ threadStatus: "deleted" }),
      createLikeableAnswer({ ownerIsActive: false }),
      createLikeableAnswer({ ownerUserDeletedAt: now }),
    ]) {
      const unavailable = createLikeStore({ answers: [answer] });

      await expect(
        submitLike({ store: unavailable.store }),
      ).resolves.toMatchObject({ status: "denied", reason: "not_found" });
    }
  });

  it("denies like bursts before mutating the answer", async () => {
    const likes = createLikeStore();
    const rateLimiter = (
      options: RateLimitOptions,
    ): Promise<RateLimitDecision> =>
      Promise.resolve(
        options.key.endsWith(":burst")
          ? { allowed: false, retryAfterSeconds: 30 }
          : { allowed: true },
      );

    await expect(
      submitLike({ rateLimiter, store: likes.store }),
    ).resolves.toMatchObject({ status: "denied", reason: "rate_limited" });
    expect(likes.likeKeys()).toEqual([]);
  });
});

describe("follow actions", () => {
  it("follows and unfollows idempotently with one durable follow notification", async () => {
    const follows = createFollowStore();

    await expect(submitFollow({ store: follows.store })).resolves.toMatchObject(
      {
        status: "followed",
      },
    );
    await expect(submitFollow({ store: follows.store })).resolves.toMatchObject(
      {
        status: "followed",
      },
    );
    expect(follows.followKeys()).toEqual(["profile_actor:profile_target"]);

    await expect(
      submitFollow({ intent: "unfollow", store: follows.store }),
    ).resolves.toMatchObject({ status: "unfollowed" });
    await expect(
      submitFollow({ intent: "unfollow", store: follows.store }),
    ).resolves.toMatchObject({ status: "unfollowed" });
    expect(follows.followKeys()).toEqual([]);
    await expect(submitFollow({ store: follows.store })).resolves.toMatchObject(
      {
        status: "followed",
      },
    );
    expect(follows.followKeys()).toEqual(["profile_actor:profile_target"]);
    expect(follows.notifications).toEqual([
      {
        actorUserId: "user_actor",
        id: "notification_1",
        recipientUserId: "user_target",
      },
    ]);
  });

  it("denies self, suspended, blocked, inactive, and deleted targets", async () => {
    const self = createFollowStore({
      profiles: [
        createFollowTarget({
          id: "profile_actor",
          userId: "user_actor",
          username: "actor",
        }),
      ],
    });
    await expect(
      submitFollow({ store: self.store, username: "actor" }),
    ).resolves.toMatchObject({ status: "denied", reason: "self_follow" });

    const suspended = createFollowStore();
    await expect(
      submitFollow({
        session: { ...completedSession, suspensionStatus: "active" },
        store: suspended.store,
      }),
    ).resolves.toMatchObject({ status: "denied", reason: "suspended" });

    const blocked = createFollowStore({
      blockedTargetProfileIds: ["profile_target"],
    });
    await expect(submitFollow({ store: blocked.store })).resolves.toMatchObject(
      {
        status: "denied",
        reason: "blocked",
      },
    );

    for (const profile of [
      createFollowTarget({ isActive: false }),
      createFollowTarget({ userDeletedAt: now }),
    ]) {
      const unavailable = createFollowStore({ profiles: [profile] });

      await expect(
        submitFollow({ store: unavailable.store }),
      ).resolves.toMatchObject({ status: "denied", reason: "not_found" });
    }
  });

  it("denies daily follow limits before mutating the relationship", async () => {
    const follows = createFollowStore();
    const rateLimiter = (): Promise<RateLimitDecision> =>
      Promise.resolve({ allowed: false, retryAfterSeconds: 600 });

    await expect(
      submitFollow({ rateLimiter, store: follows.store }),
    ).resolves.toMatchObject({ status: "denied", reason: "rate_limited" });
    expect(follows.followKeys()).toEqual([]);
  });
});

describe("social feed", () => {
  it("maps store-filtered followed answers and preserves public visibility", async () => {
    const store = createFeedStore({
      followedProfileIds: ["profile_owner"],
      rows: [
        createFeedRow({ threadItemPublicId: "visible" }),
        createFeedRow({
          ownerProfileId: "profile_unfollowed",
          threadItemPublicId: "unfollowed",
        }),
        createFeedRow({ blockedByOwner: true, threadItemPublicId: "blocked" }),
        createFeedRow({
          itemStatus: "unpublished",
          threadItemPublicId: "draft",
        }),
        createFeedRow({
          initialItemStatus: "unpublished",
          threadItemPublicId: "hidden_initial_follow_up",
        }),
        createFeedRow({ ownerIsActive: false, threadItemPublicId: "inactive" }),
        createFeedRow({
          displayQuestionText: "Secret prompt",
          questionTextMode: "hidden",
          threadItemPublicId: "hidden_question",
        }),
      ],
    });

    const feed = await loadSocialFeed({ session: completedSession, store });

    expect(feed.items.map((item) => item.threadItemPublicId)).toEqual([
      "visible",
      "hidden_question",
    ]);
    expect(feed.items[1]?.questionText).toBeNull();
    expect(JSON.stringify(feed.items)).not.toContain("Secret prompt");
  });

  it("includes a hidden question only for its profile owner", async () => {
    const store = createFeedStore({
      followedProfileIds: [completedSession.profile.id],
      rows: [
        createFeedRow({
          displayQuestionText: null,
          originalQuestionText: "Owner-only feed question",
          ownerProfileId: completedSession.profile.id,
          ownerUserId: completedSession.user.id,
          questionTextMode: "hidden",
        }),
      ],
    });

    const feed = await loadSocialFeed({ session: completedSession, store });

    expect(feed.items[0]?.questionText).toBe("Owner-only feed question");
  });

  it("paginates with a stable newest-first cursor", async () => {
    const rows = Array.from({ length: 25 }, (_, index) =>
      createFeedRow({
        createdAt: new Date(
          `2026-05-31T10:${String(index).padStart(2, "0")}:00.000Z`,
        ),
        publishedAt: new Date(
          `2026-05-31T11:${String(index).padStart(2, "0")}:00.000Z`,
        ),
        threadItemPublicId: `titem_${String(index).padStart(2, "0")}`,
      }),
    );
    const store = createFeedStore({
      followedProfileIds: ["profile_owner"],
      rows,
    });
    const firstPage = await loadSocialFeed({
      session: completedSession,
      store,
    });
    const secondPage = await loadSocialFeed({
      cursor: decodeRequiredCursor(firstPage.nextCursor),
      session: completedSession,
      store,
    });

    expect(firstPage.items).toHaveLength(20);
    expect(firstPage.items[0]?.threadItemPublicId).toBe("titem_24");
    expect(firstPage.items.at(-1)?.threadItemPublicId).toBe("titem_05");
    expect(secondPage.items.map((item) => item.threadItemPublicId)).toEqual([
      "titem_04",
      "titem_03",
      "titem_02",
      "titem_01",
      "titem_00",
    ]);
    expect(secondPage.nextCursor).toBeUndefined();
  });

  it("skips unrelated mutations and same-route GETs while revalidating feed mutations", () => {
    const feedUrl = new URL("https://asides.test/feed");

    expect(
      shouldRevalidateFeed({
        currentUrl: feedUrl,
        defaultShouldRevalidate: true,
        formAction: "/reports",
        nextUrl: feedUrl,
      } as Parameters<typeof shouldRevalidateFeed>[0]),
    ).toBe(false);

    expect(
      shouldRevalidateFeed({
        currentUrl: feedUrl,
        defaultShouldRevalidate: true,
        formAction: "/likes",
        nextUrl: feedUrl,
      } as Parameters<typeof shouldRevalidateFeed>[0]),
    ).toBe(true);

    expect(
      shouldRevalidateFeed({
        currentUrl: feedUrl,
        defaultShouldRevalidate: true,
        formAction: "/follows",
        nextUrl: feedUrl,
      } as Parameters<typeof shouldRevalidateFeed>[0]),
    ).toBe(true);

    expect(
      shouldRevalidateFeed({
        currentUrl: feedUrl,
        defaultShouldRevalidate: true,
        nextUrl: new URL("https://asides.test/feed#top"),
      } as Parameters<typeof shouldRevalidateFeed>[0]),
    ).toBe(false);
  });
});

async function submitLike({
  intent = "like",
  publishRealtime,
  session = completedSession,
  store,
  rateLimiter,
}: {
  intent?: "like" | "unlike";
  publishRealtime?: RealtimeNotificationPublisher;
  session?: CompletedProfileSessionSummary;
  store: LikeActionStore;
  rateLimiter?: (options: RateLimitOptions) => Promise<RateLimitDecision>;
}) {
  const formData = new FormData();

  formData.set("intent", intent);
  formData.set("threadItemPublicId", "titem_1");
  formData.set("returnTo", "/person#published-answers");

  return handleLikeAction({
    createId: () => "notification_1",
    formData,
    now,
    ...(publishRealtime === undefined ? {} : { publishRealtime }),
    session,
    store,
    ...(rateLimiter === undefined ? {} : { rateLimiter }),
  });
}

function createLikeStore({
  answers = [createLikeableAnswer()],
  blockedOwnerProfileIds = [],
}: {
  answers?: LikeableAnswer[];
  blockedOwnerProfileIds?: string[];
} = {}) {
  const likeKeys = new Set<string>();
  const notificationDedupeKeys = new Set<string>();
  const notifications: {
    actorUserId: string;
    ownerUserId: string;
    threadItemId: string;
  }[] = [];
  const store: LikeActionStore = {
    findAnswerForLike(publicId) {
      return Promise.resolve(
        answers.find((answer) => answer.publicId === publicId),
      );
    },
    isActorBlockedByOwner({ ownerProfileId }) {
      return Promise.resolve(blockedOwnerProfileIds.includes(ownerProfileId));
    },
    likeAnswer(params) {
      const likeKey = createLikeKey(params);

      if (likeKeys.has(likeKey)) {
        return Promise.resolve({ notificationCreated: false });
      }

      likeKeys.add(likeKey);

      const dedupeKey = createNotificationDedupeKey(params);

      if (notificationDedupeKeys.has(dedupeKey)) {
        return Promise.resolve({ notificationCreated: false });
      }

      notificationDedupeKeys.add(dedupeKey);
      notifications.push({
        actorUserId: params.session.user.id,
        ownerUserId: params.answer.ownerUserId,
        threadItemId: params.answer.id,
      });

      return Promise.resolve({ notificationCreated: true });
    },
    unlikeAnswer(params) {
      likeKeys.delete(createLikeKey(params));

      return Promise.resolve();
    },
  };

  return {
    notifications,
    store,
    likeKeys: () => [...likeKeys].sort(),
  };
}

function createLikeKey(params: LikeMutationParams) {
  return `${params.session.profile.id}:${params.answer.id}`;
}

function createNotificationDedupeKey(params: LikeMutationParams) {
  return `${params.session.user.id}:${params.answer.id}:${params.answer.ownerUserId}`;
}

function createLikeableAnswer(
  overrides: Partial<LikeableAnswer> = {},
): LikeableAnswer {
  return {
    id: "item_1",
    publicId: "titem_1",
    threadId: "thread_1",
    ownerProfileId: "profile_owner",
    ownerUserId: "user_owner",
    ownerIsActive: true,
    ownerUserDeletedAt: null,
    itemStatus: "published",
    itemDeletedAt: null,
    threadStatus: "published",
    initialItemStatus: "published",
    initialItemDeletedAt: null,
    ...overrides,
  };
}

async function submitFollow({
  intent = "follow",
  publishRealtime,
  session = completedSession,
  store,
  username = "target",
  rateLimiter,
}: {
  intent?: "follow" | "unfollow";
  publishRealtime?: RealtimeNotificationPublisher;
  session?: CompletedProfileSessionSummary;
  store: FollowActionStore;
  username?: string;
  rateLimiter?: (options: RateLimitOptions) => Promise<RateLimitDecision>;
}) {
  const formData = new FormData();

  formData.set("intent", intent);
  formData.set("username", username);
  formData.set("returnTo", "/target");

  return handleFollowAction({
    createId: () => "notification_1",
    formData,
    now,
    ...(publishRealtime === undefined ? {} : { publishRealtime }),
    session,
    store,
    ...(rateLimiter === undefined ? {} : { rateLimiter }),
  });
}

function createFollowStore({
  blockedTargetProfileIds = [],
  profiles = [createFollowTarget()],
}: {
  blockedTargetProfileIds?: string[];
  profiles?: FollowTargetProfile[];
} = {}) {
  const followKeys = new Set<string>();
  const notificationDedupeKeys = new Set<string>();
  const notifications: {
    actorUserId: string;
    id: string;
    recipientUserId: string;
  }[] = [];
  const store: FollowActionStore = {
    findTargetProfileByUsername(username) {
      return Promise.resolve(
        profiles.find((profile) => profile.username === username),
      );
    },
    isActorBlockedByTarget({ targetProfileId }) {
      return Promise.resolve(blockedTargetProfileIds.includes(targetProfileId));
    },
    followProfile(params) {
      const followKey = createFollowKey(params);

      if (followKeys.has(followKey)) {
        return Promise.resolve({ notificationCreated: false });
      }

      followKeys.add(followKey);

      const notificationKey = createFollowNotificationKey(params);

      if (notificationDedupeKeys.has(notificationKey)) {
        return Promise.resolve({ notificationCreated: false });
      }

      notificationDedupeKeys.add(notificationKey);
      notifications.push({
        actorUserId: params.session.user.id,
        id: params.createId(),
        recipientUserId: params.target.userId,
      });

      return Promise.resolve({ notificationCreated: true });
    },
    unfollowProfile(params) {
      followKeys.delete(createFollowKey(params));

      return Promise.resolve();
    },
  };

  return {
    notifications,
    store,
    followKeys: () => [...followKeys].sort(),
  };
}

function createFollowKey(params: FollowMutationParams) {
  return `${params.session.profile.id}:${params.target.id}`;
}

function createFollowNotificationKey(params: FollowMutationParams) {
  return `${params.session.user.id}:${params.target.userId}`;
}

function createFollowTarget(
  overrides: Partial<FollowTargetProfile> = {},
): FollowTargetProfile {
  return {
    id: "profile_target",
    userId: "user_target",
    username: "target",
    isActive: true,
    userDeletedAt: null,
    ...overrides,
  };
}

function isVisibleSocialFeedRow(row: SocialFeedRow) {
  return (
    isPublicThreadItemVisible({
      threadStatus: row.threadStatus ?? "published",
      initialItemStatus: row.initialItemStatus ?? "published",
      initialItemDeletedAt: row.initialItemDeletedAt ?? null,
      itemStatus: row.itemStatus ?? "published",
      itemDeletedAt: row.itemDeletedAt ?? null,
    }) &&
    (row.ownerIsActive ?? true) &&
    (row.ownerUserDeletedAt ?? null) === null &&
    !(row.blockedByOwner ?? false)
  );
}

function createFeedStore({
  followedProfileIds,
  rows,
}: {
  followedProfileIds: string[];
  rows: SocialFeedRow[];
}): SocialFeedStore {
  return {
    findFeedRows({ cursor, limit }) {
      return Promise.resolve(
        rows
          .filter((row) => followedProfileIds.includes(row.ownerProfileId))
          .filter(isVisibleSocialFeedRow)
          .filter((row) => isAfterCursor(row, cursor))
          .sort(compareFeedRowsForTest)
          .slice(0, limit),
      );
    },
  };
}

function createFeedRow(overrides: Partial<SocialFeedRow> = {}): SocialFeedRow {
  return {
    threadItemId: "item_1",
    threadItemPublicId: "titem_1",
    threadPublicId: "thr_1",
    answerText: "Published answer",
    itemStatus: "published",
    itemDeletedAt: null,
    publishedAt: new Date("2026-05-31T11:00:00.000Z"),
    createdAt: new Date("2026-05-31T10:00:00.000Z"),
    threadStatus: "published",
    initialItemStatus: "published",
    initialItemDeletedAt: null,
    ownerProfileId: "profile_owner",
    ownerUserId: "user_owner",
    ownerUsername: "owner",
    ownerDisplayName: "Owner",
    ownerAvatarUrl: null,
    ownerIsActive: true,
    ownerUserDeletedAt: null,
    ownerShowLikeCounts: true,
    blockedByOwner: false,
    questionStatus: "answered",
    questionDeletedAt: null,
    questionTextMode: "original",
    displayQuestionText: "What should I read next?",
    originalQuestionText: "What should I read next?",
    identityMode: "guest_anonymous",
    askerDisplayName: null,
    askerUsername: null,
    likeCount: 2,
    viewerLiked: false,
    ...overrides,
  };
}

function isAfterCursor(row: SocialFeedRow, cursor: FeedCursor | undefined) {
  if (cursor === undefined) {
    return true;
  }

  const sortTime = getFeedSortTime(row).getTime();
  const cursorSortTime = new Date(cursor.publishedAt).getTime();

  if (sortTime !== cursorSortTime) {
    return sortTime < cursorSortTime;
  }

  const createdTime = row.createdAt.getTime();
  const cursorCreatedTime = new Date(cursor.createdAt).getTime();

  if (createdTime !== cursorCreatedTime) {
    return createdTime < cursorCreatedTime;
  }

  return row.threadItemPublicId < cursor.publicId;
}

function compareFeedRowsForTest(left: SocialFeedRow, right: SocialFeedRow) {
  const sortOrder =
    getFeedSortTime(right).getTime() - getFeedSortTime(left).getTime();

  if (sortOrder !== 0) {
    return sortOrder;
  }

  const createdOrder = right.createdAt.getTime() - left.createdAt.getTime();

  if (createdOrder !== 0) {
    return createdOrder;
  }

  return right.threadItemPublicId.localeCompare(left.threadItemPublicId);
}

function getFeedSortTime(row: SocialFeedRow) {
  return row.publishedAt ?? row.createdAt;
}

function decodeRequiredCursor(cursor: string | undefined) {
  const decoded = decodeFeedCursor(cursor);

  if (decoded === undefined) {
    throw new Error("expected next cursor");
  }

  return decoded;
}

const completedSession = {
  status: "authenticated",
  profileStatus: "complete",
  suspensionStatus: "none",
  user: {
    id: "user_actor",
    email: "actor@example.com",
    name: "Actor",
    image: undefined,
  },
  profile: {
    id: "profile_actor",
    username: "actor",
    displayName: "Actor",
    avatarUrl: null,
  },
} satisfies CompletedProfileSessionSummary;

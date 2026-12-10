import { describe, expect, it } from "vitest";

import type { CompletedProfileSessionSummary } from "~/features/auth/services/auth.service.server";
import type { RealtimeNotificationPublisher } from "~/features/notifications/services/realtime-publisher.server";
import {
  createNotificationExpiresAt,
  createQuestionAnsweredNotificationForQuestion,
  createQuestionReceivedNotification,
  getUnreadNotificationCount,
  handleNotificationAction,
  loadNotifications,
  type NotificationRow,
  type NotificationStore,
} from "~/features/notifications/services/notification.service.server";

const now = new Date("2026-05-31T12:00:00.000Z");

describe("notification helpers", () => {
  it("creates answer notifications for account askers only", () => {
    const baseParams = {
      actorUserId: "owner_user",
      createId: () => "notification_1",
      now,
      threadId: "thread_1",
      threadItemId: "item_1",
    };

    expect(
      createQuestionAnsweredNotificationForQuestion({
        ...baseParams,
        question: {
          id: "question_1",
          askerUserId: "anonymous_account_user",
          identityMode: "account_anonymous",
        },
      }),
    ).toMatchObject({
      recipientUserId: "anonymous_account_user",
      type: "question_answered",
    });
    expect(
      createQuestionAnsweredNotificationForQuestion({
        ...baseParams,
        question: {
          id: "question_2",
          askerUserId: "attributed_account_user",
          identityMode: "account_attributed",
        },
      }),
    ).toMatchObject({
      recipientUserId: "attributed_account_user",
      type: "question_answered",
    });
    expect(
      createQuestionAnsweredNotificationForQuestion({
        ...baseParams,
        question: {
          id: "question_3",
          askerUserId: null,
          identityMode: "guest_anonymous",
        },
      }),
    ).toBeUndefined();
  });

  it("suppresses the answered notification when the owner answers their own question", () => {
    expect(
      createQuestionAnsweredNotificationForQuestion({
        actorUserId: "owner_user",
        createId: () => "notification_self",
        now,
        threadId: "thread_1",
        threadItemId: "item_1",
        question: {
          id: "question_self",
          askerUserId: "owner_user",
          identityMode: "account_attributed",
        },
      }),
    ).toBeUndefined();
  });

  it("sets notification expiration exactly 180 days from now", () => {
    expect(createNotificationExpiresAt(now)).toEqual(
      new Date("2026-11-27T12:00:00.000Z"),
    );
  });

  it("creates question_received notifications while protecting anonymity, self-asks, and filtered questions", () => {
    expect(
      createQuestionReceivedNotification({
        id: "notif_guest",
        recipientUserId: "owner_user",
        askerUserId: null,
        identityMode: "guest_anonymous",
        questionId: "question_1",
        questionStatus: "inbox",
        now,
      }),
    ).toMatchObject({
      id: "notif_guest",
      recipientUserId: "owner_user",
      type: "question_received",
      actorUserId: null,
      questionId: "question_1",
    });

    expect(
      createQuestionReceivedNotification({
        id: "notif_account_anon",
        recipientUserId: "owner_user",
        askerUserId: "asker_user",
        identityMode: "account_anonymous",
        questionId: "question_2",
        questionStatus: "inbox",
        now,
      }),
    ).toMatchObject({
      recipientUserId: "owner_user",
      type: "question_received",
      actorUserId: null,
      questionId: "question_2",
    });

    expect(
      createQuestionReceivedNotification({
        id: "notif_attributed",
        recipientUserId: "owner_user",
        askerUserId: "asker_user",
        identityMode: "account_attributed",
        questionId: "question_3",
        questionStatus: "inbox",
        now,
      }),
    ).toMatchObject({
      recipientUserId: "owner_user",
      type: "question_received",
      actorUserId: "asker_user",
      questionId: "question_3",
    });

    expect(
      createQuestionReceivedNotification({
        id: "notif_self",
        recipientUserId: "owner_user",
        askerUserId: "owner_user",
        identityMode: "account_attributed",
        questionId: "question_4",
        questionStatus: "inbox",
        now,
      }),
    ).toBeUndefined();

    expect(
      createQuestionReceivedNotification({
        id: "notif_filtered",
        recipientUserId: "owner_user",
        askerUserId: "asker_user",
        identityMode: "account_attributed",
        questionId: "question_5",
        questionStatus: "filtered",
        now,
      }),
    ).toBeUndefined();
  });
});

describe("notification loading and actions", () => {
  it("loads recipient notifications only and excludes expired rows from the list", async () => {
    const notifications = createNotificationStore({
      rows: [
        createNotificationRow({ id: "visible" }),
        createNotificationRow({
          id: "other_recipient",
          recipientUserId: "other_user",
        }),
        createNotificationRow({
          id: "expired",
          expiresAt: new Date("2026-05-30T12:00:00.000Z"),
        }),
      ],
    });

    await expect(
      loadNotifications({
        now,
        session: completedSession,
        store: notifications.store,
      }),
    ).resolves.toMatchObject({
      notifications: [
        {
          id: "visible",
          targetHref: "/person/a/thread_public_1#item-item_public_1",
        },
      ],
    });
    await expect(
      getUnreadNotificationCount({
        now,
        recipientUserId: completedSession.user.id,
        store: notifications.store,
      }),
    ).resolves.toBe(1);
  });

  it("renders anonymous follow-up actors generically and links filtered follow-ups to filtered", async () => {
    const notifications = createNotificationStore({
      rows: [
        createNotificationRow({
          id: "anonymous_follow_up",
          type: "follow_up_asked",
          actorUserId: "asker_user",
          actorUsername: "asker",
          actorDisplayName: "Asker",
          actorIsActive: true,
          questionIdentityMode: "account_anonymous",
          questionPublicId: "qst_1",
          questionStatus: "inbox",
          threadItemPublicId: null,
          threadItemStatus: null,
        }),
        createNotificationRow({
          id: "filtered_follow_up",
          type: "follow_up_asked",
          questionPublicId: "qst_filtered",
          questionStatus: "filtered",
          threadItemPublicId: null,
          threadItemStatus: null,
        }),
      ],
    });

    const page = await loadNotifications({
      now,
      session: completedSession,
      store: notifications.store,
    });

    expect(page.notifications).toEqual([
      expect.objectContaining({
        id: "anonymous_follow_up",
        actor: undefined,
        isRead: false,
        targetHref: "/answer/qst_1",
      }),
      expect.objectContaining({
        id: "filtered_follow_up",
        isRead: false,
        targetHref: "/filtered",
      }),
    ]);
  });

  it("masks non-attributed question_received actors and resolves safe question target links", async () => {
    const notifications = createNotificationStore({
      rows: [
        createNotificationRow({
          id: "anonymous_question",
          type: "question_received",
          actorUserId: "asker_user",
          actorUsername: "asker",
          actorDisplayName: "Asker",
          actorIsActive: true,
          questionIdentityMode: "account_anonymous",
          questionPublicId: "qst_inbox",
          questionStatus: "inbox",
          threadPublicId: null,
          threadStatus: null,
          threadItemPublicId: null,
          threadItemStatus: null,
        }),
        createNotificationRow({
          id: "attributed_question",
          type: "question_received",
          actorUserId: "asker_user",
          actorUsername: "asker",
          actorDisplayName: "Asker",
          actorIsActive: true,
          questionIdentityMode: "account_attributed",
          questionPublicId: "qst_draft",
          questionStatus: "draft",
          threadPublicId: null,
          threadStatus: null,
          threadItemPublicId: null,
          threadItemStatus: null,
        }),
        createNotificationRow({
          id: "answered_question",
          type: "question_received",
          questionPublicId: "qst_answered",
          questionStatus: "answered",
          threadPublicId: null,
          threadStatus: null,
          threadItemPublicId: null,
          threadItemStatus: null,
        }),
      ],
    });

    const page = await loadNotifications({
      now,
      session: completedSession,
      store: notifications.store,
    });

    expect(page.notifications).toEqual([
      expect.objectContaining({
        id: "anonymous_question",
        actor: undefined,
        targetHref: "/answer/qst_inbox",
      }),
      expect.objectContaining({
        id: "attributed_question",
        actor: {
          displayName: "Asker",
          username: "asker",
          avatarUrl: null,
        },
        targetHref: "/answer/qst_draft",
      }),
      expect.objectContaining({
        id: "answered_question",
        targetHref: undefined,
      }),
    ]);
  });

  it("marks one notification read for the current recipient only", async () => {
    const notifications = createNotificationStore({
      rows: [
        createNotificationRow({ id: "mine" }),
        createNotificationRow({ id: "theirs", recipientUserId: "other_user" }),
      ],
    });

    await expect(
      handleNotificationAction({
        formData: createActionFormData({
          intent: "mark_read",
          notificationId: "mine",
        }),
        now,
        session: completedSession,
        store: notifications.store,
      }),
    ).resolves.toEqual({
      status: "marked_read",
      redirectTo: "/person/a/thread_public_1#item-item_public_1",
    });
    await handleNotificationAction({
      formData: createActionFormData({
        intent: "mark_read",
        notificationId: "theirs",
      }),
      now,
      session: completedSession,
      store: notifications.store,
    });

    expect(notifications.rows.find((row) => row.id === "mine")?.readAt).toBe(
      now,
    );
    expect(
      notifications.rows.find((row) => row.id === "theirs")?.readAt,
    ).toBeNull();
  });

  it("can mark one notification read and stay on notifications without joining target rows", async () => {
    const notifications = createNotificationStore({
      rows: [createNotificationRow({ id: "mine" })],
    });

    await expect(
      handleNotificationAction({
        formData: createActionFormData({
          intent: "mark_read",
          notificationId: "mine",
          redirectTo: "notifications",
        }),
        now,
        session: completedSession,
        store: notifications.store,
      }),
    ).resolves.toEqual({
      status: "marked_read",
      redirectTo: "/notifications",
    });

    expect(notifications.findByIdCalls).toBe(0);
    expect(notifications.rows.find((row) => row.id === "mine")?.readAt).toBe(
      now,
    );
  });

  it("marks all current recipient unread unexpired notifications read", async () => {
    const notifications = createNotificationStore({
      rows: [
        createNotificationRow({ id: "mine_unread" }),
        createNotificationRow({
          id: "mine_read",
          readAt: new Date("2026-05-31T10:00:00.000Z"),
        }),
        createNotificationRow({
          id: "mine_expired",
          expiresAt: new Date("2026-05-30T12:00:00.000Z"),
        }),
        createNotificationRow({
          id: "theirs_unread",
          recipientUserId: "other_user",
        }),
      ],
    });

    await expect(
      handleNotificationAction({
        formData: createActionFormData({ intent: "mark_all_read" }),
        now,
        session: completedSession,
        store: notifications.store,
      }),
    ).resolves.toEqual({
      status: "marked_all_read",
      redirectTo: "/notifications",
    });

    expect(
      notifications.rows.find((row) => row.id === "mine_unread")?.readAt,
    ).toBe(now);
    expect(
      notifications.rows.find((row) => row.id === "mine_read")?.readAt,
    ).toEqual(new Date("2026-05-31T10:00:00.000Z"));
    expect(
      notifications.rows.find((row) => row.id === "mine_expired")?.readAt,
    ).toBeNull();
    expect(
      notifications.rows.find((row) => row.id === "theirs_unread")?.readAt,
    ).toBeNull();
  });

  it("emits sync signals when marking one or all notifications read", async () => {
    const signals: Parameters<RealtimeNotificationPublisher>[0][] = [];
    const notifications = createNotificationStore({
      rows: [createNotificationRow({ id: "mine" })],
    });

    await handleNotificationAction({
      formData: createActionFormData({
        intent: "mark_read",
        notificationId: "mine",
        redirectTo: "notifications",
      }),
      now,
      publishRealtime: (signal) => signals.push(signal),
      session: completedSession,
      store: notifications.store,
    });
    await handleNotificationAction({
      formData: createActionFormData({ intent: "mark_all_read" }),
      now,
      publishRealtime: (signal) => signals.push(signal),
      session: completedSession,
      store: notifications.store,
    });

    expect(signals).toEqual([
      { recipientUserId: "user_1", kind: "sync" },
      { recipientUserId: "user_1", kind: "sync" },
    ]);
  });
});

interface FakeNotificationRow extends NotificationRow {
  recipientUserId: string;
  expiresAt: Date;
}

function createNotificationStore({ rows }: { rows: FakeNotificationRow[] }) {
  let findByIdCalls = 0;

  const store: NotificationStore = {
    countUnreadNotifications({ now: currentTime, recipientUserId }) {
      return Promise.resolve(
        rows.filter(
          (row) =>
            row.recipientUserId === recipientUserId &&
            row.readAt === null &&
            row.expiresAt > currentTime,
        ).length,
      );
    },
    findNotificationByIdForRecipient({
      id,
      now: currentTime,
      recipientUserId,
    }) {
      findByIdCalls += 1;

      return Promise.resolve(
        rows.find(
          (row) =>
            row.id === id &&
            row.recipientUserId === recipientUserId &&
            row.expiresAt > currentTime,
        ),
      );
    },
    findNotificationsForRecipient({
      limit,
      now: currentTime,
      recipientUserId,
    }) {
      return Promise.resolve(
        rows
          .filter(
            (row) =>
              row.recipientUserId === recipientUserId &&
              row.expiresAt > currentTime,
          )
          .sort(
            (left, right) =>
              right.createdAt.getTime() - left.createdAt.getTime(),
          )
          .slice(0, limit),
      );
    },
    markAllNotificationsRead({ now: currentTime, recipientUserId }) {
      for (const row of rows) {
        if (
          row.recipientUserId === recipientUserId &&
          row.readAt === null &&
          row.expiresAt > currentTime
        ) {
          row.readAt = currentTime;
        }
      }

      return Promise.resolve();
    },
    markNotificationRead({ id, now: currentTime, recipientUserId }) {
      const row = rows.find(
        (candidate) =>
          candidate.id === id && candidate.recipientUserId === recipientUserId,
      );

      if (row !== undefined) {
        row.readAt = currentTime;
      }

      return Promise.resolve();
    },
  };

  return {
    get findByIdCalls() {
      return findByIdCalls;
    },
    rows,
    store,
  };
}

function createNotificationRow(
  overrides: Partial<FakeNotificationRow> = {},
): FakeNotificationRow {
  return {
    id: "notification_1",
    recipientUserId: "user_1",
    type: "question_answered",
    actorUserId: "actor_user",
    readAt: null,
    createdAt: now,
    expiresAt: new Date("2026-11-27T12:00:00.000Z"),
    actorUsername: "actor",
    actorDisplayName: "Actor",
    actorAvatarUrl: null,
    actorIsActive: true,
    actorUserDeletedAt: null,
    ownerUsername: "person",
    ownerIsActive: true,
    ownerUserDeletedAt: null,
    threadPublicId: "thread_public_1",
    threadStatus: "published",
    threadItemPublicId: "item_public_1",
    threadItemStatus: "published",
    threadItemDeletedAt: null,
    questionPublicId: "qst_1",
    questionStatus: "answered",
    questionDeletedAt: null,
    questionIdentityMode: "account_attributed",
    ...overrides,
  };
}

function createActionFormData(
  submission:
    | { intent: "mark_all_read" }
    | {
        intent: "mark_read";
        notificationId: string;
        redirectTo?: "notifications";
      },
) {
  const formData = new FormData();

  formData.set("intent", submission.intent);

  if (submission.intent === "mark_read") {
    formData.set("notificationId", submission.notificationId);
    if (submission.redirectTo !== undefined) {
      formData.set("redirectTo", submission.redirectTo);
    }
  }

  return formData;
}

const completedSession = {
  status: "authenticated",
  profileStatus: "complete",
  suspensionStatus: "none",
  user: {
    id: "user_1",
    email: "person@example.com",
    name: "Person",
    image: undefined,
  },
  profile: {
    id: "profile_1",
    username: "person",
    displayName: "Person",
    avatarUrl: null,
  },
} satisfies CompletedProfileSessionSummary;

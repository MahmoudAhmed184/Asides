import "dotenv/config";

import { randomBytes, randomUUID } from "node:crypto";

import { describe, expect, it, vi } from "vitest";
import { generateVAPIDKeys } from "web-push";

import { createRuntimeDatabase } from "../app/db/client.server.ts";
import { createDrizzleInboxActionStore } from "../app/features/inbox/services/inbox-actions.service.server.ts";
import { createQuestionReceivedNotification } from "../app/features/notifications/services/notification.service.server.ts";
import {
  MAX_PUSH_SUBSCRIPTIONS_PER_USER,
  createDrizzlePushNotificationStore,
  sendWebPushNotificationForSignal,
} from "../app/features/notifications/services/push-notification.server.ts";
import { createDrizzlePublicQuestionStore } from "../app/features/profiles/services/ask-question.service.server.ts";
import {
  createDrizzleAskerRegretStore,
  deleteOwnQuestion,
} from "../app/features/profiles/services/asker-regret.service.server.ts";

const databaseUrl = process.env.DIRECT_DATABASE_URL ?? process.env.DATABASE_URL;
const runIntegrationTest = databaseUrl === undefined ? it.skip : it;

describe("realtime notifications PostgreSQL integration", () => {
  runIntegrationTest(
    "applies question_received migration, persists notifications transactionally, and cleans up on regret and recipient delete",
    async () => {
      const database = createRuntimeDatabase(databaseUrl);
      const pool = database.$client;
      const questionStore = createDrizzlePublicQuestionStore(database);
      const regretStore = createDrizzleAskerRegretStore(database);
      const inboxStore = createDrizzleInboxActionStore(database);
      const suffix = `rn_pg_${process.pid}_${randomUUID().replaceAll("-", "")}`;
      const recipient = await createMember(pool, `${suffix}_recipient`);
      const asker = await createMember(pool, `${suffix}_asker`);
      const now = new Date();

      try {
        const enumResult = await pool.query(
          `
            select enumlabel
            from pg_enum e
            join pg_type t on t.oid = e.enumtypid
            where t.typname = 'notification_type'
          `,
        );
        expect(enumResult.rows.map((row) => row.enumlabel)).toContain(
          "question_received",
        );

        // 1. Account-anonymous inbox question inserts notification with null actorUserId.
        const anonQuestionId = `${suffix}_q_anon`;
        const anonPublicId = `${suffix}_pub_anon`;
        const anonNotification = createQuestionReceivedNotification({
          id: `${suffix}_n_anon`,
          recipientUserId: recipient.userId,
          askerUserId: asker.userId,
          identityMode: "account_anonymous",
          questionId: anonQuestionId,
          questionStatus: "inbox",
          now,
        });
        expect(anonNotification?.actorUserId).toBeNull();

        const anonResult = await questionStore.createQuestion({
          question: buildQuestionRow({
            id: anonQuestionId,
            publicId: anonPublicId,
            recipient,
            askerUserId: asker.userId,
            askerProfileId: null,
            identityMode: "account_anonymous",
            status: "inbox",
            text: "Anonymous PostgreSQL notification?",
            suffix,
            now,
          }),
          notification: anonNotification,
        });
        expect(anonResult).toEqual({ notificationCreated: true });

        // 2. Account-attributed inbox question sets actorUserId and survives until deleted.
        const attributedQuestionId = `${suffix}_q_attr`;
        const attributedPublicId = `${suffix}_pub_attr`;
        const attributedNotification = createQuestionReceivedNotification({
          id: `${suffix}_n_attr`,
          recipientUserId: recipient.userId,
          askerUserId: asker.userId,
          identityMode: "account_attributed",
          questionId: attributedQuestionId,
          questionStatus: "inbox",
          now,
        });
        expect(attributedNotification?.actorUserId).toBe(asker.userId);

        await questionStore.createQuestion({
          question: buildQuestionRow({
            id: attributedQuestionId,
            publicId: attributedPublicId,
            recipient,
            askerUserId: asker.userId,
            askerProfileId: asker.profileId,
            identityMode: "account_attributed",
            status: "inbox",
            text: "Attributed PostgreSQL notification?",
            suffix,
            now,
          }),
          notification: attributedNotification,
        });

        // 3. Filtered and self-ask questions create no notification rows.
        const filteredNotification = createQuestionReceivedNotification({
          id: `${suffix}_n_filtered`,
          recipientUserId: recipient.userId,
          askerUserId: asker.userId,
          identityMode: "account_attributed",
          questionId: `${suffix}_q_filtered`,
          questionStatus: "filtered",
          now,
        });
        expect(filteredNotification).toBeUndefined();

        const selfNotification = createQuestionReceivedNotification({
          id: `${suffix}_n_self`,
          recipientUserId: recipient.userId,
          askerUserId: recipient.userId,
          identityMode: "account_attributed",
          questionId: `${suffix}_q_self`,
          questionStatus: "inbox",
          now,
        });
        expect(selfNotification).toBeUndefined();

        const storedRows = await pool.query(
          `
            select id, type::text as type, actor_user_id, question_id, read_at
            from notifications
            where recipient_user_id = $1
            order by id asc
          `,
          [recipient.userId],
        );
        expect(storedRows.rows).toEqual([
          {
            id: `${suffix}_n_anon`,
            type: "question_received",
            actor_user_id: null,
            question_id: anonQuestionId,
            read_at: null,
          },
          {
            id: `${suffix}_n_attr`,
            type: "question_received",
            actor_user_id: asker.userId,
            question_id: attributedQuestionId,
            read_at: null,
          },
        ]);

        // 4. Failed transaction rolls back question insert (no dangling notification).
        const rollbackQuestionId = `${suffix}_q_rollback`;
        await expect(
          questionStore.createQuestion({
            question: buildQuestionRow({
              id: rollbackQuestionId,
              publicId: anonPublicId,
              recipient,
              askerUserId: asker.userId,
              askerProfileId: null,
              identityMode: "account_anonymous",
              status: "inbox",
              text: "Duplicate public ID?",
              suffix,
              now,
            }),
            notification: createQuestionReceivedNotification({
              id: `${suffix}_n_rollback`,
              recipientUserId: recipient.userId,
              askerUserId: asker.userId,
              identityMode: "account_anonymous",
              questionId: rollbackQuestionId,
              questionStatus: "inbox",
              now,
            }),
          }),
        ).rejects.toBeDefined();

        const rollbackNotificationCount = await pool.query(
          `select count(*)::int as count from notifications where id = $1`,
          [`${suffix}_n_rollback`],
        );
        expect(rollbackNotificationCount.rows[0]?.count).toBe(0);

        // 5. Asker regret deletion removes its question_received notification inside the tx.
        const emittedRegretSignals = [];
        const regretResult = await deleteOwnQuestion({
          now: new Date(now.getTime() + 1_000),
          publicId: anonPublicId,
          publishRealtime: (signal) => {
            emittedRegretSignals.push(signal);
          },
          session: {
            status: "authenticated",
            profileStatus: "complete",
            suspensionStatus: "none",
            user: {
              id: asker.userId,
              name: "Asker",
              email: `${suffix}_asker@example.test`,
            },
            profile: {
              id: asker.profileId,
              username: `${suffix}_asker`,
              displayName: "Asker",
            },
          },
          store: regretStore,
        });
        expect(regretResult).toEqual({ status: "updated" });
        expect(emittedRegretSignals).toEqual([
          { recipientUserId: recipient.userId, kind: "sync" },
        ]);

        const afterRegretNotifications = await pool.query(
          `select id from notifications where question_id = $1`,
          [anonQuestionId],
        );
        expect(afterRegretNotifications.rows).toHaveLength(0);

        // 6. Recipient inbox delete clears unread notifications while keeping read ones.
        const readQuestionId = `${suffix}_q_read`;
        await questionStore.createQuestion({
          question: buildQuestionRow({
            id: readQuestionId,
            publicId: `${suffix}_pub_read`,
            recipient,
            askerUserId: null,
            askerProfileId: null,
            identityMode: "guest_anonymous",
            status: "inbox",
            text: "Already read question?",
            suffix,
            now,
          }),
          notification: createQuestionReceivedNotification({
            id: `${suffix}_n_read`,
            recipientUserId: recipient.userId,
            askerUserId: null,
            identityMode: "guest_anonymous",
            questionId: readQuestionId,
            questionStatus: "inbox",
            now,
          }),
        });
        await pool.query(
          `update notifications set read_at = $2 where id = $1`,
          [`${suffix}_n_read`, now],
        );

        await inboxStore.deleteQuestionByRecipient({
          questionId: attributedQuestionId,
          deletedAt: new Date(now.getTime() + 2_000),
        });
        await inboxStore.deleteQuestionByRecipient({
          questionId: readQuestionId,
          deletedAt: new Date(now.getTime() + 2_000),
        });

        const remainingRecipientNotifications = await pool.query(
          `select id from notifications where recipient_user_id = $1`,
          [recipient.userId],
        );
        expect(remainingRecipientNotifications.rows).toEqual([
          { id: `${suffix}_n_read` },
        ]);
      } finally {
        await cleanupMember(pool, recipient);
        await cleanupMember(pool, asker);
        await pool.end();
      }
    },
    30_000,
  );

  runIntegrationTest(
    "persists push subscriptions, enforces 10-device cap, saves preferences, and cleans up failed/gone subscriptions",
    async () => {
      const database = createRuntimeDatabase(databaseUrl);
      const pool = database.$client;
      const pushStore = createDrizzlePushNotificationStore(database);
      const suffix = `push_pg_${process.pid}_${randomUUID().replaceAll("-", "")}`;
      const owner = await createMember(pool, `${suffix}_owner`);
      const other = await createMember(pool, `${suffix}_other`);
      const now = new Date();
      const vapidKeys = generateVAPIDKeys();
      const p256dh = Buffer.concat([
        Buffer.from([0x04]),
        randomBytes(64),
      ]).toString("base64url");
      const auth = randomBytes(16).toString("base64url");

      try {
        // 1. Register up to 10 subscriptions; 11th distinct endpoint hits limit_reached.
        for (let i = 0; i < MAX_PUSH_SUBSCRIPTIONS_PER_USER; i += 1) {
          const saved = await pushStore.upsertSubscription({
            id: `${suffix}_sub_${String(i)}`,
            userId: owner.userId,
            endpoint: `https://fcm.googleapis.com/fcm/send/${suffix}_${String(i)}`,
            p256dh,
            auth,
            userAgentLabel: "Chrome on Linux",
            now,
          });
          expect(saved.status).toBe("saved");
        }

        const capHit = await pushStore.upsertSubscription({
          id: `${suffix}_sub_overflow`,
          userId: owner.userId,
          endpoint: `https://fcm.googleapis.com/fcm/send/${suffix}_overflow`,
          p256dh,
          auth,
          userAgentLabel: "Chrome on Linux",
          now,
        });
        expect(capHit).toEqual({ status: "limit_reached" });

        // Re-registering an existing endpoint succeeds even at the 10-device cap.
        const updatedExisting = await pushStore.upsertSubscription({
          id: `${suffix}_sub_retry`,
          userId: owner.userId,
          endpoint: `https://fcm.googleapis.com/fcm/send/${suffix}_0`,
          p256dh,
          auth,
          userAgentLabel: "Firefox on Linux",
          now,
        });
        expect(updatedExisting).toEqual({
          status: "saved",
          id: `${suffix}_sub_0`,
          userAgentLabel: "Firefox on Linux",
        });

        // Reassigning an endpoint to another user transfers ownership cleanly.
        const reassigned = await pushStore.upsertSubscription({
          id: `${suffix}_sub_reassign`,
          userId: other.userId,
          endpoint: `https://fcm.googleapis.com/fcm/send/${suffix}_1`,
          p256dh,
          auth,
          userAgentLabel: "Safari on iOS",
          now,
        });
        expect(reassigned).toEqual({
          status: "saved",
          id: `${suffix}_sub_1`,
          userAgentLabel: "Safari on iOS",
        });
        expect(await pushStore.findSubscriptionsForUser(owner.userId)).toHaveLength(
          MAX_PUSH_SUBSCRIPTIONS_PER_USER - 1,
        );

        // 2. Notification preferences roundtrip and sendWebPushNotificationForSignal delivery + 410/failure cleanup.
        await pushStore.upsertPreferencesForUser({
          userId: other.userId,
          preferences: {
            pushQuestionsEnabled: true,
            pushAnswersEnabled: false,
            pushSocialEnabled: false,
          },
          now,
        });
        expect(await pushStore.findPreferencesForUser(other.userId)).toEqual({
          pushQuestionsEnabled: true,
          pushAnswersEnabled: false,
          pushSocialEnabled: false,
        });

        // Add a second endpoint for `other` to verify 410 deletion alongside success update.
        await pushStore.upsertSubscription({
          id: `${suffix}_sub_gone`,
          userId: other.userId,
          endpoint: `https://fcm.googleapis.com/fcm/send/${suffix}_gone`,
          p256dh,
          auth,
          userAgentLabel: "Edge on Windows",
          now,
        });

        const errorSpy = vi
          .spyOn(console, "error")
          .mockImplementation(() => undefined);
        try {
          await sendWebPushNotificationForSignal({
            environment: {
              APP_URL: "https://asides.example",
              DATABASE_URL: databaseUrl,
              VAPID_PUBLIC_KEY: vapidKeys.publicKey,
              VAPID_PRIVATE_KEY: vapidKeys.privateKey,
              VAPID_SUBJECT: "mailto:support@asides.example",
            },
            now,
            sendPush: (subscription) => {
              if (subscription.endpoint.endsWith("_gone")) {
                return Promise.reject(
                  Object.assign(new Error("Gone"), { statusCode: 410 }),
                );
              }
              return Promise.resolve({ statusCode: 201 });
            },
            signal: {
              recipientUserId: other.userId,
              kind: "created",
              type: "question_received",
            },
            store: pushStore,
          });
        } finally {
          errorSpy.mockRestore();
        }

        const otherSubs = await pushStore.findSubscriptionsForUser(other.userId);
        expect(otherSubs).toHaveLength(1);
        expect(otherSubs[0]?.id).toBe(`${suffix}_sub_1`);
        expect(otherSubs[0]?.lastUsedAt).not.toBeNull();

        // 5 transient failures delete the stale subscription.
        for (let attempt = 0; attempt < 5; attempt += 1) {
          await pushStore.recordSubscriptionFailure(`${suffix}_sub_1`);
        }
        expect(await pushStore.findSubscriptionsForUser(other.userId)).toHaveLength(
          0,
        );
      } finally {
        await cleanupMember(pool, owner);
        await cleanupMember(pool, other);
        await pool.end();
      }
    },
    30_000,
  );
});

async function createMember(pool, prefix) {
  const member = {
    userId: `${prefix}_user`,
    profileId: `${prefix}_profile`,
  };
  await pool.query(
    `insert into users (id, name, email) values ($1, $2, $3)`,
    [member.userId, prefix, `${prefix}@example.test`],
  );
  await pool.query(
    `insert into profiles (id, user_id, username, display_name) values ($1, $2, $3, $4)`,
    [member.profileId, member.userId, prefix, prefix],
  );
  return member;
}

function buildQuestionRow({
  askerProfileId,
  askerUserId,
  id,
  identityMode,
  now,
  publicId,
  recipient,
  status,
  suffix,
  text,
}) {
  return {
    id,
    publicId,
    recipientProfileId: recipient.profileId,
    recipientUserId: recipient.userId,
    askerUserId,
    askerProfileId,
    identityMode,
    status,
    originalText: text,
    normalizedTextHash: `${suffix}_hash_${id}`,
    ipHash: `${suffix}_ip`,
    userAgentHash: `${suffix}_ua`,
    safetyFingerprintHash: `${suffix}_fp`,
    safetyMetadataRetainUntil: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
    createdAt: now,
    updatedAt: now,
  };
}

async function cleanupMember(pool, member) {
  await pool.query(
    `delete from push_subscriptions where user_id = $1`,
    [member.userId],
  );
  await pool.query(
    `delete from notification_preferences where user_id = $1`,
    [member.userId],
  );
  await pool.query(
    `delete from notifications where recipient_user_id = $1 or actor_user_id = $1`,
    [member.userId],
  );
  await pool.query(
    `delete from questions where recipient_user_id = $1 or asker_user_id = $1`,
    [member.userId],
  );
  await pool.query(`delete from profiles where id = $1`, [member.profileId]);
  await pool.query(`delete from users where id = $1`, [member.userId]);
}

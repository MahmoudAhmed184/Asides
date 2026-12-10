import { describe, expect, it } from "vitest";

import type { CurrentSessionSummary } from "~/features/auth/services/auth.service.server";
import {
  ASK_TIMING_TOKEN_MAX_AGE_MILLISECONDS,
  createAskTimingToken,
} from "~/features/profiles/services/ask-friction.service.server";
import type { QuestionReceivedNotification } from "~/features/notifications/services/notification.service.server";
import type { RealtimeNotificationPublisher } from "~/features/notifications/services/realtime-publisher.server";
import {
  decideQuestionSafety,
  getPublicAskFlashForResult,
  submitPublicQuestion,
  type NewPublicQuestion,
  type PublicQuestionSafetyInput,
  type PublicQuestionSafetyStore,
  type PublicQuestionStore,
} from "~/features/profiles/services/ask-question.service.server";
import type { PublicQuestionIdentity } from "~/features/profiles/validations/profile.validations";
import type {
  PublicProfile,
  PublicProfileStore,
  PublicUsernameReservation,
} from "~/features/profiles/queries/profile.queries.server";
import type {
  RateLimitDecision,
  RateLimitOptions,
} from "~/lib/rate-limit.server";

const now = new Date("2026-05-31T12:00:00.000Z");

describe("submitPublicQuestion", () => {
  it("rejects direct submissions to a suspended recipient", async () => {
    const profile = createProfile({ suspensionStatus: "active" });
    const result = await submitQuestion({
      profile,
    });

    expect(result).toMatchObject({
      status: "denied",
      formError: "This profile is not accepting new questions right now.",
    });
  });

  it("returns field errors for invalid question text", async () => {
    const questions = createQuestionStore();

    const result = await submitQuestion({
      formData: createQuestionFormData({ question: "" }),
      questionStore: questions.store,
    });

    expect(result).toMatchObject({
      status: "invalid",
      fieldErrors: {
        question: "Enter a question.",
      },
    });
    expect(questions.created).toEqual([]);
  });

  it("drops honeypot submissions with generic success semantics", async () => {
    const questions = createQuestionStore();

    const result = await submitQuestion({
      formData: createQuestionFormData({ website: "https://bot.example" }),
      questionStore: questions.store,
    });

    expect(result).toMatchObject({
      status: "dropped",
      reason: "honeypot",
    });
    expect(questions.created).toEqual([]);
  });

  it("drops missing or too-fast timing tokens", async () => {
    const questions = createQuestionStore();

    await expect(
      submitQuestion({
        formData: createQuestionFormData({ timingToken: "" }),
        questionStore: questions.store,
      }),
    ).resolves.toMatchObject({
      status: "dropped",
      reason: "timing",
      timing: {
        reason: "missing",
      },
    });

    await expect(
      submitQuestion({
        formData: createQuestionFormData({
          timingToken: createAskTimingToken({
            profileId: "profile_1",
            username: "person",
            now,
          }),
        }),
        questionStore: questions.store,
      }),
    ).resolves.toMatchObject({
      status: "dropped",
      reason: "timing",
      timing: {
        reason: "too_fast",
      },
    });

    expect(questions.created).toEqual([]);
  });

  it("preserves question text and returns an error for an expired timing token", async () => {
    const questions = createQuestionStore();
    const result = await submitQuestion({
      formData: createQuestionFormData({
        question: "Please keep this question",
        timingToken: createAskTimingToken({
          profileId: "profile_1",
          username: "person",
          now: new Date(
            now.getTime() - ASK_TIMING_TOKEN_MAX_AGE_MILLISECONDS - 1,
          ),
        }),
      }),
      questionStore: questions.store,
    });

    expect(result).toMatchObject({
      status: "invalid",
      values: { question: "Please keep this question" },
      formError: "Your question was not sent. Please try again.",
    });
    expect(
      getPublicAskFlashForResult({ result, session: anonymousSession }),
    ).toMatchObject({
      status: "error",
      values: { question: "Please keep this question" },
    });
    expect(questions.created).toEqual([]);
  });

  it("rejects rate-limited submissions without creating questions", async () => {
    const questions = createQuestionStore();

    const result = await submitQuestion({
      questionStore: questions.store,
      rateLimiter: () =>
        Promise.resolve({
          allowed: false,
          retryAfterSeconds: 60,
        }),
    });

    expect(result).toMatchObject({
      status: "rate_limited",
      retryAfterSeconds: 60,
    });
    expect(questions.created).toEqual([]);
  });

  it("returns an error flash for rate-limited submissions", async () => {
    const result = await submitQuestion({
      rateLimiter: () =>
        Promise.resolve({
          allowed: false,
          retryAfterSeconds: 60,
        }),
    });

    expect(
      getPublicAskFlashForResult({ result, session: anonymousSession }),
    ).toEqual({
      status: "error",
      values: {
        question: "What should I read next?",
        identityMode: "anonymous",
      },
      formError: "Too many questions. Try again in 1 minute.",
    });
  });

  it("denies anonymous-disabled guest asks without creating questions", async () => {
    const questions = createQuestionStore();

    const result = await submitQuestion({
      profile: createProfile({ anonymousQuestionsEnabled: false }),
      questionStore: questions.store,
    });

    expect(result).toMatchObject({
      status: "denied",
      formError: "This profile only accepts questions from signed-in profiles.",
    });
    expect(questions.created).toEqual([]);
  });

  it("denies asks from a deactivated completed profile", async () => {
    const questions = createQuestionStore();

    const result = await submitQuestion({
      questionStore: questions.store,
      session: { ...completedSession, profileActive: false },
    });

    expect(result).toMatchObject({
      status: "denied",
      formError: "Questions are unavailable while your profile is deactivated.",
    });
    expect(questions.created).toEqual([]);
  });

  it("allows a follower to ask a followers-only profile", async () => {
    const questions = createQuestionStore();

    const result = await submitQuestion({
      profile: createProfile({ askPermission: "followers" }),
      questionStore: questions.store,
      session: completedSession,
      viewerFollowsProfile: true,
    });

    expect(result).toMatchObject({ status: "created" });
    expect(questions.created).toHaveLength(1);
  });

  it("denies a non-follower from asking a followers-only profile", async () => {
    const questions = createQuestionStore();

    const result = await submitQuestion({
      profile: createProfile({ askPermission: "followers" }),
      questionStore: questions.store,
      session: completedSession,
    });

    expect(result).toMatchObject({
      status: "denied",
      formError: "Only followers can ask this profile a question.",
    });
    expect(questions.created).toEqual([]);
  });

  it.each([
    {
      label: "guest anonymous",
      identityMode: "anonymous",
      session: anonymousSession,
      expected: {
        identityMode: "guest_anonymous",
        askerUserId: null,
        askerProfileId: null,
      },
    },
    {
      label: "logged-in anonymous",
      identityMode: "anonymous",
      session: completedSession,
      expected: {
        identityMode: "account_anonymous",
        askerUserId: "user_2",
        askerProfileId: null,
      },
    },
    {
      label: "logged-in attributed",
      identityMode: "attributed",
      session: completedSession,
      expected: {
        identityMode: "account_attributed",
        askerUserId: "user_2",
        askerProfileId: "profile_2",
      },
    },
  ] as const)("creates $label questions in the inbox", async (caseData) => {
    const questions = createQuestionStore();

    const result = await submitQuestion({
      formData: createQuestionFormData({
        identityMode: caseData.identityMode,
        question: " What should I read next? ",
      }),
      questionStore: questions.store,
      session: caseData.session,
    });

    expect(result).toMatchObject({
      status: "created",
      identityMode: caseData.expected.identityMode,
      questionPublicId: "question_public_1",
    });
    expect(questions.created).toHaveLength(1);
    expect(questions.created[0]).toMatchObject({
      id: "question_1",
      publicId: "question_public_1",
      recipientProfileId: "profile_1",
      recipientUserId: "user_1",
      status: "inbox",
      originalText: "What should I read next?",
      ...caseData.expected,
    });
    expect(questions.created[0]?.normalizedTextHash).toEqual(
      expect.any(String),
    );
    expect(questions.created[0]?.safetyFingerprintHash).toEqual(
      expect.any(String),
    );
    expect(questions.created[0]?.safetyMetadataRetainUntil.toISOString()).toBe(
      "2026-06-30T12:00:00.000Z",
    );
  });

  it.each([
    {
      identityMode: "attributed",
      expectedIdentityMode: "account_attributed",
      expectedAskerProfileId: "profile_1",
    },
    {
      identityMode: "anonymous",
      expectedIdentityMode: "account_anonymous",
      expectedAskerProfileId: null,
    },
  ] as const)(
    "creates an $identityMode self-question despite owner intake gates",
    async ({ expectedAskerProfileId, expectedIdentityMode, identityMode }) => {
      const questions = createQuestionStore();

      const result = await submitQuestion({
        formData: createQuestionFormData({ identityMode }),
        profile: createProfile({
          acceptingQuestions: false,
          askPermission: "off",
        }),
        questionStore: questions.store,
        session: ownerSession,
      });

      expect(result).toMatchObject({
        status: "created",
        identityMode: expectedIdentityMode,
      });
      expect(questions.created).toHaveLength(1);
      expect(questions.created[0]).toMatchObject({
        askerUserId: "user_1",
        askerProfileId: expectedAskerProfileId,
        identityMode: expectedIdentityMode,
        recipientProfileId: "profile_1",
        recipientUserId: "user_1",
        status: "inbox",
      });
    },
  );

  it("uses the safety hook to filter or drop questions generically", async () => {
    const filteredQuestions = createQuestionStore();

    await expect(
      submitQuestion({
        questionStore: filteredQuestions.store,
        safetyDecider: () => "filter",
      }),
    ).resolves.toMatchObject({
      status: "created",
    });
    expect(filteredQuestions.created[0]?.status).toBe("filtered");

    const droppedQuestions = createQuestionStore();

    await expect(
      submitQuestion({
        questionStore: droppedQuestions.store,
        safetyDecider: () => "drop",
      }),
    ).resolves.toMatchObject({
      status: "dropped",
      reason: "safety",
    });
    expect(droppedQuestions.created).toEqual([]);
  });

  it("passes account sender ids to the safety hook when available", async () => {
    let safetyInput: PublicQuestionSafetyInput | undefined;

    await submitQuestion({
      formData: createQuestionFormData({ identityMode: "attributed" }),
      safetyDecider: (input) => {
        safetyInput = input;
        return "allow";
      },
      session: completedSession,
    });

    expect(safetyInput).toBeDefined();

    if (safetyInput === undefined) {
      throw new Error("expected safety input");
    }

    expect(safetyInput).toMatchObject({
      askerUserId: "user_2",
      askerProfileId: "profile_2",
      identityMode: "account_attributed",
      targetProfileId: "profile_1",
    });
    expect(safetyInput.ipHash).toEqual(expect.any(String));
    expect(safetyInput.safetyFingerprintHash).toEqual(expect.any(String));
  });

  it("drops blocked senders with generic success semantics", async () => {
    const questions = createQuestionStore();
    const safetyStore = createSafetyStore({
      matchingBlocks: [{ id: "block_1" }],
    });

    await expect(
      submitQuestion({
        questionStore: questions.store,
        safetyDecider: (input) =>
          decideQuestionSafety(input, safetyStore.store),
      }),
    ).resolves.toMatchObject({
      status: "dropped",
      reason: "safety",
    });
    expect(questions.created).toEqual([]);
  });

  it("filters muted phrase matches", async () => {
    const questions = createQuestionStore();
    const safetyStore = createSafetyStore({
      mutedPhrases: [{ normalizedPhrase: "مزعج جدا" }],
    });

    await expect(
      submitQuestion({
        formData: createQuestionFormData({ question: "هذا سؤال مزعج   جدا" }),
        questionStore: questions.store,
        safetyDecider: (input) =>
          decideQuestionSafety(input, safetyStore.store),
      }),
    ).resolves.toMatchObject({
      status: "created",
    });
    expect(questions.created[0]?.status).toBe("filtered");
    expect(questions.notifications).toEqual([]);
  });

  it("creates question_received notifications for inbox asks while protecting anonymity and suppressing self-asks", async () => {
    const guestStore = createQuestionStore();
    await submitQuestion({
      questionStore: guestStore.store,
      session: anonymousSession,
    });
    expect(guestStore.notifications).toEqual([
      expect.objectContaining({
        id: "notification_1",
        recipientUserId: "user_1",
        type: "question_received",
        actorUserId: null,
        questionId: "question_1",
      }),
    ]);

    const accountAnonStore = createQuestionStore();
    await submitQuestion({
      formData: createQuestionFormData({ identityMode: "anonymous" }),
      questionStore: accountAnonStore.store,
      session: completedSession,
    });
    expect(accountAnonStore.notifications).toEqual([
      expect.objectContaining({
        recipientUserId: "user_1",
        type: "question_received",
        actorUserId: null,
        questionId: "question_1",
      }),
    ]);

    const attributedStore = createQuestionStore();
    await submitQuestion({
      formData: createQuestionFormData({ identityMode: "attributed" }),
      questionStore: attributedStore.store,
      session: completedSession,
    });
    expect(attributedStore.notifications).toEqual([
      expect.objectContaining({
        recipientUserId: "user_1",
        type: "question_received",
        actorUserId: "user_2",
        questionId: "question_1",
      }),
    ]);

    const selfStore = createQuestionStore();
    await submitQuestion({
      formData: createQuestionFormData({ identityMode: "attributed" }),
      questionStore: selfStore.store,
      session: ownerSession,
    });
    expect(selfStore.created).toHaveLength(1);
    expect(selfStore.notifications).toEqual([]);
  });

  it("emits realtime question_received signals only for inbox notifications after commit", async () => {
    const signals: Parameters<RealtimeNotificationPublisher>[0][] = [];

    await submitQuestion({
      publishRealtime: (signal) => signals.push(signal),
      session: anonymousSession,
    });
    await submitQuestion({
      publishRealtime: (signal) => signals.push(signal),
      safetyDecider: () => "filter",
      session: anonymousSession,
    });
    await submitQuestion({
      publishRealtime: (signal) => signals.push(signal),
      session: ownerSession,
    });

    expect(signals).toEqual([
      {
        recipientUserId: "user_1",
        kind: "created",
        type: "question_received",
      },
    ]);
  });
});

describe("decideQuestionSafety", () => {
  it("checks owner blocks before muted phrases", async () => {
    const safetyStore = createSafetyStore({
      matchingBlocks: [{ id: "block_1" }],
      mutedPhrases: [{ normalizedPhrase: "blocked text" }],
    });

    await expect(
      decideQuestionSafety(createSafetyInput(), safetyStore.store),
    ).resolves.toBe("drop");
    expect(safetyStore.mutedPhraseLookups).toEqual([]);
  });
});

async function submitQuestion({
  formData = createQuestionFormData(),
  profile = createProfile(),
  publishRealtime,
  questionStore = createQuestionStore().store,
  rateLimiter = () => Promise.resolve({ allowed: true }),
  safetyDecider,
  session = anonymousSession,
  viewerFollowsProfile = false,
}: {
  formData?: FormData;
  profile?: PublicProfile;
  publishRealtime?: RealtimeNotificationPublisher;
  questionStore?: PublicQuestionStore;
  rateLimiter?: (options: RateLimitOptions) => Promise<RateLimitDecision>;
  safetyDecider?: Parameters<typeof submitPublicQuestion>[0]["safetyDecider"];
  session?: CurrentSessionSummary;
  viewerFollowsProfile?: boolean;
} = {}) {
  return submitPublicQuestion({
    createId: createIdSequence(["question_1"]),
    createNotificationId: createIdSequence(["notification_1"]),
    createQuestionPublicId: () => "question_public_1",
    formData,
    now,
    profileStore: createProfileStore({
      profiles: [profile],
      viewerFollowsProfile,
    }),
    ...(publishRealtime === undefined ? {} : { publishRealtime }),
    rateLimiter,
    request: createRequest(),
    safetyDecider: safetyDecider ?? (() => "allow"),
    session,
    store: questionStore,
    username: "person",
  });
}

function createQuestionFormData(
  values: Partial<{
    question: string;
    identityMode: PublicQuestionIdentity;
    timingToken: string;
    website: string;
  }> = {},
) {
  const formData = new FormData();

  formData.set("question", values.question ?? "What should I read next?");
  formData.set("identityMode", values.identityMode ?? "anonymous");
  formData.set(
    "timingToken",
    values.timingToken ??
      createAskTimingToken({
        profileId: "profile_1",
        username: "person",
        now: new Date(now.getTime() - 2_000),
      }),
  );

  if (values.website !== undefined) {
    formData.set("website", values.website);
  }

  return formData;
}

function createProfileStore({
  profiles = [],
  reservations = [],
  viewerFollowsProfile = false,
}: {
  profiles?: PublicProfile[];
  reservations?: PublicUsernameReservation[];
  viewerFollowsProfile?: boolean;
}): PublicProfileStore {
  return {
    findProfileByUsername(username) {
      return Promise.resolve(
        profiles.find((profile) => profile.username === username),
      );
    },
    findUsernameReservation(username) {
      return Promise.resolve(
        reservations.find((reservation) => reservation.username === username),
      );
    },
    findViewerFollow() {
      return Promise.resolve(viewerFollowsProfile);
    },
  };
}

function createQuestionStore() {
  const created: NewPublicQuestion[] = [];
  const notifications: QuestionReceivedNotification[] = [];
  const store: PublicQuestionStore = {
    createQuestion({ notification, question }) {
      created.push(question);

      if (notification !== undefined) {
        notifications.push(notification);
      }

      return Promise.resolve({ notificationCreated: notification !== undefined });
    },
  };

  return {
    created,
    notifications,
    store,
  };
}

function createSafetyStore({
  matchingBlocks = [],
  mutedPhrases = [],
}: {
  matchingBlocks?: { id: string }[];
  mutedPhrases?: { normalizedPhrase: string }[];
} = {}) {
  const blockLookups: Omit<
    PublicQuestionSafetyInput,
    "text" | "identityMode"
  >[] = [];
  const mutedPhraseLookups: string[] = [];
  const store: PublicQuestionSafetyStore = {
    findMatchingBlocks(input) {
      blockLookups.push(input);
      return Promise.resolve(matchingBlocks);
    },
    findMutedPhrasesForProfile(profileId) {
      mutedPhraseLookups.push(profileId);
      return Promise.resolve(mutedPhrases);
    },
  };

  return {
    blockLookups,
    mutedPhraseLookups,
    store,
  };
}

function createSafetyInput(
  overrides: Partial<PublicQuestionSafetyInput> = {},
): PublicQuestionSafetyInput {
  return {
    text: "What should I read next?",
    identityMode: "guest_anonymous",
    targetProfileId: "profile_1",
    askerUserId: null,
    askerProfileId: null,
    safetyFingerprintHash: "fingerprint_hash_1",
    ipHash: "ip_hash_1",
    ...overrides,
  };
}

function createProfile(overrides: Partial<PublicProfile> = {}): PublicProfile {
  return {
    id: "profile_1",
    userId: "user_1",
    username: "person",
    displayName: "Person",
    avatarUrl: null,
    bio: null,
    isActive: true,
    acceptingQuestions: true,
    anonymousQuestionsEnabled: true,
    askPermission: "everyone",
    showFollowerCounts: true,
    showLikeCounts: true,
    userDeletedAt: null,
    suspensionStatus: "none",
    ...overrides,
  };
}

function createRequest() {
  return new Request("https://app.example.com/person/questions", {
    headers: {
      "user-agent": "vitest",
      "x-forwarded-for": "203.0.113.1",
    },
  });
}

function createIdSequence(ids: string[]) {
  return () => ids.shift() ?? "extra_id";
}

const anonymousSession = {
  status: "anonymous",
} satisfies CurrentSessionSummary;

const completedSession = {
  status: "authenticated",
  profileStatus: "complete",
  suspensionStatus: "none",
  user: {
    id: "user_2",
    email: "asker@example.com",
    name: "Asker",
    image: undefined,
  },
  profile: {
    id: "profile_2",
    username: "asker",
    displayName: "Asker",
    avatarUrl: null,
  },
} satisfies CurrentSessionSummary;

const ownerSession = {
  ...completedSession,
  user: {
    ...completedSession.user,
    id: "user_1",
  },
  profile: {
    ...completedSession.profile,
    id: "profile_1",
    username: "person",
    displayName: "Person",
  },
} satisfies CurrentSessionSummary;

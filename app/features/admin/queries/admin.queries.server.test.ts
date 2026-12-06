import { describe, expect, it } from "vitest";

import {
  loadAdminReportDetail,
  loadAdminReportQueue,
  type AdminReportLoaderStore,
  type StoredAdminReport,
  type StoredReportRelatedActivity,
} from "~/features/admin/queries/admin.queries.server";
import { decodeAdminReportCursor } from "~/features/admin/validations/admin-pagination.server";

const now = new Date("2026-05-31T12:00:00.000Z");

describe("admin report loaders", () => {
  it("loads status-filtered queue rows with safe metadata only", async () => {
    const report = createStoredReport();
    const store = createAdminLoaderStore({ reports: [report] });

    const queue = await loadAdminReportQueue({
      status: "open",
      store: store.store,
    });

    expect(queue.reports).toEqual([
      expect.objectContaining({
        id: "report_1",
        targetLabel: "Private question",
        contentPreview: "What should I read next?",
        metadata: ["Signed-in sender"],
      }),
    ]);
    expect(JSON.stringify(queue)).not.toContain("asker_user_sensitive");
    expect(JSON.stringify(queue)).not.toContain("raw_ip_hash_sensitive");
    expect(JSON.stringify(queue)).not.toContain("raw_fingerprint_sensitive");
  });

  it("paginates the report queue with a stable created-at and ID cursor", async () => {
    const reports = Array.from({ length: 21 }, (_, index) =>
      createStoredReportAt(index),
    );
    const store = createAdminLoaderStore({ reports });

    const firstPage = await loadAdminReportQueue({
      status: "open",
      store: store.store,
    });

    expect(firstPage.reports).toHaveLength(20);
    expect(firstPage.reports.at(-1)?.id).toBe("report_19");
    expect(decodeAdminReportCursor(firstPage.nextCursor)).toEqual({
      createdAt: new Date("2026-05-31T11:59:41.000Z"),
      id: "report_19",
    });

    const secondPage = await loadAdminReportQueue({
      cursor: decodeAdminReportCursor(firstPage.nextCursor),
      status: "open",
      store: store.store,
    });

    expect(secondPage.reports.map((report) => report.id)).toEqual([
      "report_20",
    ]);
    expect(secondPage.nextCursor).toBeUndefined();
    expect(secondPage.counts.open).toBe(21);
  });

  it("does not expose anonymous asker IDs or raw safety hashes in detail data", async () => {
    const report = createStoredReport();
    const store = createAdminLoaderStore({ reports: [report] });

    const detail = await loadAdminReportDetail({
      reportId: "report_1",
      store: store.store,
    });

    expect(detail).toMatchObject({
      status: "found",
      detail: {
        target: {
          type: "question",
          senderLabel: "Signed-in anonymous sender",
        },
        related: {
          questionSafetyCounts: {
            sameSafetyFingerprintQuestionCount: 3,
            sameIpQuestionCount: 2,
            sameNormalizedTextQuestionCount: 5,
          },
        },
      },
    });
    const serialized = JSON.stringify(detail);

    expect(serialized).not.toContain("asker_user_sensitive");
    expect(serialized).not.toContain("asker_profile_sensitive");
    expect(serialized).not.toContain("raw_ip_hash_sensitive");
    expect(serialized).not.toContain("raw_fingerprint_sensitive");
    expect(serialized).not.toContain("updatedAt");
    expect(serialized).not.toContain("displayName");
    expect(serialized).not.toContain("isActive");
  });

  it("does not serialize generated provenance or fingerprint-presence hints", async () => {
    const baseTarget = createStoredReport().target;

    if (baseTarget?.type !== "question") {
      throw new Error("expected a question target fixture");
    }

    const report = createStoredReport({
      target: {
        ...baseTarget,
        safetyFingerprintHash: null,
        ipHash: null,
      },
    });
    const store = createAdminLoaderStore({ reports: [report] });

    const detail = await loadAdminReportDetail({
      reportId: "report_1",
      store: store.store,
    });

    const serialized = JSON.stringify(detail);
    expect(serialized).not.toContain("no safety fingerprint");
    expect(serialized).not.toContain("no IP signal");
  });

  it("enforces full public visibility invariants when mapping thread_item and profile targets", async () => {
    const publishedAnswer = createStoredThreadItemReport();
    const removedAnswer = createStoredThreadItemReport({
      report: {
        ...createStoredThreadItemReport().report,
        id: "report_removed",
      },
      target: {
        ...createStoredThreadItemTarget(),
        status: "deleted",
        deletedAt: now,
        deletedBy: "admin",
      },
    });
    const hiddenParentThreadAnswer = createStoredThreadItemReport({
      report: {
        ...createStoredThreadItemReport().report,
        id: "report_hidden_parent",
      },
      target: {
        ...createStoredThreadItemTarget(),
        questionId: "question_2",
        threadStatus: "deleted",
      },
    });
    const hiddenInitialUnpublishedAnswer = createStoredThreadItemReport({
      report: {
        ...createStoredThreadItemReport().report,
        id: "report_hidden_initial_status",
      },
      target: {
        ...createStoredThreadItemTarget(),
        questionId: "question_3",
        initialItemStatus: "unpublished",
      },
    });
    const hiddenInitialDeletedAnswer = createStoredThreadItemReport({
      report: {
        ...createStoredThreadItemReport().report,
        id: "report_hidden_initial_deleted",
      },
      target: {
        ...createStoredThreadItemTarget(),
        questionId: "question_4",
        initialItemDeletedAt: now,
      },
    });
    const hiddenInactiveOwnerAnswer = createStoredThreadItemReport({
      report: {
        ...createStoredThreadItemReport().report,
        id: "report_hidden_inactive_owner",
      },
      target: {
        ...createStoredThreadItemTarget(),
        questionId: "question_5",
        ownerProfile: {
          ...createStoredThreadItemTarget().ownerProfile,
          isActive: false,
        },
      },
    });
    const inactiveActiveAccountProfile = createStoredProfileReport({
      report: {
        ...createStoredProfileReport().report,
        id: "report_inactive_profile",
      },
      target: {
        ...createStoredProfileTarget(),
        isActive: false,
        userDeletedAt: null,
      },
    });
    const deletedAccountProfile = createStoredProfileReport({
      report: {
        ...createStoredProfileReport().report,
        id: "report_deleted_profile",
      },
      target: {
        ...createStoredProfileTarget(),
        isActive: true,
        userDeletedAt: now,
      },
    });
    const baseQuestionReport = createStoredReport();
    if (baseQuestionReport.target?.type !== "question") {
      throw new Error("expected a question target fixture");
    }
    const deletedAskerQuestion = createStoredReport({
      report: {
        ...baseQuestionReport.report,
        id: "report_deleted_asker_question",
      },
      target: {
        ...baseQuestionReport.target,
        askerUserDeletedAt: now,
      },
    });

    const store = createAdminLoaderStore({
      reports: [
        publishedAnswer,
        removedAnswer,
        hiddenParentThreadAnswer,
        hiddenInitialUnpublishedAnswer,
        hiddenInitialDeletedAnswer,
        hiddenInactiveOwnerAnswer,
        inactiveActiveAccountProfile,
        deletedAccountProfile,
        deletedAskerQuestion,
      ],
    });

    const queue = await loadAdminReportQueue({
      status: "open",
      store: store.store,
    });
    expect(
      Object.fromEntries(
        queue.reports.map((item) => [
          item.id,
          { metadata: item.metadata, targetStatus: item.targetStatus },
        ]),
      ),
    ).toEqual({
      report_thread_1: {
        metadata: ["Thread: Published"],
        targetStatus: "published",
      },
      report_removed: {
        metadata: ["Thread: Published", "Removed by moderator"],
        targetStatus: "removed_by_moderator",
      },
      report_hidden_parent: {
        metadata: ["Thread: Deleted"],
        targetStatus: "hidden",
      },
      report_hidden_initial_status: {
        metadata: ["Thread: Published"],
        targetStatus: "hidden",
      },
      report_hidden_initial_deleted: {
        metadata: ["Thread: Published"],
        targetStatus: "hidden",
      },
      report_hidden_inactive_owner: {
        metadata: ["Thread: Published"],
        targetStatus: "hidden",
      },
      report_inactive_profile: {
        metadata: ["Account active"],
        targetStatus: "inactive",
      },
      report_deleted_profile: {
        metadata: ["Account deleted"],
        targetStatus: "deleted",
      },
      report_deleted_asker_question: {
        metadata: ["Signed-in sender"],
        targetStatus: "inbox",
      },
    });

    const publishedDetail = await loadAdminReportDetail({
      reportId: "report_thread_1",
      store: store.store,
    });
    expect(publishedDetail).toMatchObject({
      status: "found",
      detail: {
        target: {
          type: "thread_item",
          status: "published",
          publicHref: "/person/a/thr_1#item-titem_1",
        },
      },
    });
    if (publishedDetail.status === "found") {
      expect(publishedDetail.detail.availableActions).toContain(
        "remove_public_content",
      );
    }

    const removedDetail = await loadAdminReportDetail({
      reportId: "report_removed",
      store: store.store,
    });
    expect(removedDetail).toMatchObject({
      status: "found",
      detail: {
        target: {
          type: "thread_item",
          status: "removed_by_moderator",
          publicHref: null,
        },
      },
    });

    const hiddenParentDetail = await loadAdminReportDetail({
      reportId: "report_hidden_parent",
      store: store.store,
    });
    expect(hiddenParentDetail).toMatchObject({
      status: "found",
      detail: {
        target: {
          type: "thread_item",
          status: "hidden",
          publicHref: null,
        },
      },
    });

    for (const hiddenReportId of [
      "report_hidden_initial_status",
      "report_hidden_initial_deleted",
      "report_hidden_inactive_owner",
    ]) {
      const hiddenInitialDetail = await loadAdminReportDetail({
        reportId: hiddenReportId,
        store: store.store,
      });
      expect(hiddenInitialDetail).toMatchObject({
        status: "found",
        detail: {
          target: {
            type: "thread_item",
            status: "hidden",
            publicHref: null,
          },
        },
      });
      if (hiddenInitialDetail.status === "found") {
        expect(hiddenInitialDetail.detail.availableActions).not.toContain(
          "remove_public_content",
        );
      }
    }

    const inactiveOwnerDetail = await loadAdminReportDetail({
      reportId: "report_hidden_inactive_owner",
      store: store.store,
    });
    expect(inactiveOwnerDetail).toMatchObject({
      status: "found",
      detail: {
        target: {
          type: "thread_item",
          status: "hidden",
          publicHref: null,
        },
      },
    });
    if (inactiveOwnerDetail.status === "found") {
      expect(inactiveOwnerDetail.detail.availableActions).not.toContain(
        "remove_public_content",
      );
      expect(inactiveOwnerDetail.detail.availableActions).not.toContain(
        "hide_profile",
      );
      expect(inactiveOwnerDetail.detail.availableActions).toContain("warn");
    }

    const inactiveProfileDetail = await loadAdminReportDetail({
      reportId: "report_inactive_profile",
      store: store.store,
    });
    if (inactiveProfileDetail.status !== "found") {
      throw new Error("expected inactive profile detail");
    }
    expect(inactiveProfileDetail.detail.availableActions).not.toContain(
      "hide_profile",
    );
    expect(inactiveProfileDetail.detail.availableActions).toContain("warn");

    const deletedProfileDetail = await loadAdminReportDetail({
      reportId: "report_deleted_profile",
      store: store.store,
    });
    expect(deletedProfileDetail).toMatchObject({
      status: "found",
      detail: {
        availableActions: ["dismiss"],
        target: {
          type: "profile",
          status: "deleted",
          publicHref: null,
        },
      },
    });

    const deletedAskerDetail = await loadAdminReportDetail({
      reportId: "report_deleted_asker_question",
      store: store.store,
    });
    expect(deletedAskerDetail).toMatchObject({
      status: "found",
      detail: {
        availableActions: ["dismiss"],
      },
    });
  });
});

function createAdminLoaderStore({
  reports,
  related = createRelatedActivity(),
}: {
  reports: StoredAdminReport[];
  related?: StoredReportRelatedActivity;
}) {
  const store: AdminReportLoaderStore = {
    countReportsByStatus() {
      return Promise.resolve({
        open: reports.filter((report) => report.report.status === "open").length,
        reviewed: reports.filter((report) => report.report.status === "reviewed")
          .length,
        actioned: reports.filter((report) => report.report.status === "actioned")
          .length,
        dismissed: reports.filter(
          (report) => report.report.status === "dismissed",
        ).length,
      });
    },
    findReportById(reportId) {
      return Promise.resolve(
        reports.find((report) => report.report.id === reportId),
      );
    },
    findReportsByStatus({ cursor, limit, status }) {
      const page = reports
        .filter((report) => report.report.status === status)
        .sort(
          (left, right) =>
            right.report.createdAt.getTime() - left.report.createdAt.getTime() ||
            right.report.id.localeCompare(left.report.id),
        )
        .filter(
          (report) =>
            cursor === undefined ||
            report.report.createdAt.getTime() < cursor.createdAt.getTime() ||
            (report.report.createdAt.getTime() === cursor.createdAt.getTime() &&
              report.report.id < cursor.id),
        )
        .slice(0, limit);

      return Promise.resolve(
        page,
      );
    },
    findRelatedActivity() {
      return Promise.resolve(related);
    },
  };

  return { store };
}

function createStoredReportAt(index: number) {
  const report = createStoredReport();

  return {
    ...report,
    report: {
      ...report.report,
      id: `report_${String(index)}`,
      createdAt: new Date(now.getTime() - index * 1_000),
    },
  };
}

function createStoredReport(
  overrides: Partial<StoredAdminReport> = {},
): StoredAdminReport {
  return {
    report: {
      id: "report_1",
      targetType: "question",
      targetId: "question_1",
      reason: "harassment",
      details: "The sender keeps targeting me.",
      status: "open",
      reviewedAt: null,
      createdAt: now,
    },
    target: {
      type: "question",
      id: "question_1",
      publicId: "qst_1",
      status: "inbox",
      originalText: "What should I read next?",
      identityMode: "account_anonymous",
      askerUserId: "asker_user_sensitive",
      askerProfileId: "asker_profile_sensitive",
      askerUserDeletedAt: null,
      askerProfile: null,
      recipientProfile: {
        id: "recipient_profile_1",
        userId: "recipient_user_1",
        username: "person",
      },
      deletedAt: null,
      safetyFingerprintHash: "raw_fingerprint_sensitive",
      ipHash: "raw_ip_hash_sensitive",
      normalizedTextHash: "raw_text_hash_sensitive",
      createdAt: now,
    },
    ...overrides,
  };
}

function createStoredThreadItemTarget(): Extract<
  NonNullable<StoredAdminReport["target"]>,
  { type: "thread_item" }
> {
  return {
    type: "thread_item",
    id: "thread_item_1",
    publicId: "titem_1",
    threadId: "thread_1",
    threadPublicId: "thr_1",
    questionId: "question_1",
    initialQuestionId: "question_1",
    answerText: "Published public answer text",
    displayQuestionText: "Original public question text",
    questionTextMode: "original",
    status: "published",
    threadStatus: "published",
    initialItemStatus: "published",
    initialItemDeletedAt: null,
    deletedAt: null,
    deletedBy: null,
    publishedAt: now,
    ownerProfile: {
      id: "owner_profile_1",
      userId: "owner_user_1",
      username: "person",
      isActive: true,
      userDeletedAt: null,
    },
    createdAt: now,
  };
}

function createStoredThreadItemReport(
  overrides: Partial<StoredAdminReport> = {},
): StoredAdminReport {
  return {
    report: {
      id: "report_thread_1",
      targetType: "thread_item",
      targetId: "thread_item_1",
      reason: "harassment",
      details: null,
      status: "open",
      reviewedAt: null,
      createdAt: now,
    },
    target: createStoredThreadItemTarget(),
    ...overrides,
  };
}

function createStoredProfileTarget(): Extract<
  NonNullable<StoredAdminReport["target"]>,
  { type: "profile" }
> {
  return {
    type: "profile",
    id: "profile_1",
    userId: "user_1",
    username: "person",
    displayName: "Person",
    bio: "Short public bio",
    isActive: true,
    userDeletedAt: null,
    createdAt: now,
  };
}

function createStoredProfileReport(
  overrides: Partial<StoredAdminReport> = {},
): StoredAdminReport {
  return {
    report: {
      id: "report_profile_1",
      targetType: "profile",
      targetId: "profile_1",
      reason: "harassment",
      details: null,
      status: "open",
      reviewedAt: null,
      createdAt: now,
    },
    target: createStoredProfileTarget(),
    ...overrides,
  };
}

function createRelatedActivity(): StoredReportRelatedActivity {
  return {
    reports: [
      {
        id: "report_1",
        reason: "harassment",
        status: "open",
        createdAt: now,
      },
    ],
    adminActions: [],
    questionSafetyCounts: {
      sameSafetyFingerprintQuestionCount: 3,
      sameIpQuestionCount: 2,
      sameNormalizedTextQuestionCount: 5,
    },
  };
}

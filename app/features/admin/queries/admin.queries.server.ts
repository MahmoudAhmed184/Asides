import { and, count, desc, eq, inArray, lt, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { getRuntimeDatabase, type RuntimeDatabase } from "~/db/client.server";
import {
  adminActions,
  authUsers,
  profiles,
  questions,
  reports,
  threadItems,
  threads,
} from "~/db/schema";
import type {
  moderationReportReasonValues,
  moderationReportStatusValues,
  moderationReportTargetTypeValues,
} from "~/db/schema/moderation-values";
import {
  adminActionValues,
  type AdminActionType,
  type AdminQueueStatus,
} from "~/features/admin/validations/admin.validations";
import {
  encodeAdminReportCursor,
  type AdminReportCursor,
} from "~/features/admin/validations/admin-pagination.server";
import { isPublicThreadItemVisible } from "~/features/threads/thread-visibility";

export type AdminReportTargetType =
  (typeof moderationReportTargetTypeValues)[number];
export type AdminReportReason = (typeof moderationReportReasonValues)[number];
export type AdminReportStatus = (typeof moderationReportStatusValues)[number];

export interface StoredAdminReportRecord {
  id: string;
  targetType: AdminReportTargetType;
  targetId: string;
  reason: AdminReportReason;
  details: string | null;
  status: AdminReportStatus;
  reviewedAt: Date | null;
  createdAt: Date;
}

export type StoredAdminTarget =
  | StoredQuestionAdminTarget
  | StoredThreadItemAdminTarget
  | StoredProfileAdminTarget;

export interface StoredPublicProfileSummary {
  id: string;
  userId: string;
  username: string;
}

export type StoredAdminActionTarget =
  | {
      type: "question";
      id: string;
      askerUserId: string | null;
      askerProfileId: string | null;
      askerUserDeletedAt: Date | null;
    }
  | {
      type: "thread_item";
      id: string;
      threadId: string;
      questionId: string;
      initialQuestionId: string;
      status: "draft" | "published" | "unpublished" | "deleted";
      threadStatus: "draft" | "published" | "unpublished" | "deleted";
      initialItemStatus: "draft" | "published" | "unpublished" | "deleted";
      initialItemDeletedAt: Date | null;
      deletedAt: Date | null;
      ownerProfile: {
        id: string;
        userId: string;
        isActive: boolean;
        userDeletedAt: Date | null;
      };
    }
  | {
      type: "profile";
      id: string;
      userId: string;
      isActive: boolean;
      userDeletedAt: Date | null;
    };

export interface StoredAdminActionReport {
  report: {
    id: string;
    targetType: AdminReportTargetType;
    targetId: string;
    status: AdminReportStatus;
  };
  target: StoredAdminActionTarget | undefined;
}

export interface StoredQuestionAdminTarget {
  type: "question";
  id: string;
  publicId: string;
  status: "inbox" | "filtered" | "draft" | "answered";
  originalText: string;
  identityMode: "guest_anonymous" | "account_anonymous" | "account_attributed";
  askerUserId: string | null;
  askerProfileId: string | null;
  askerUserDeletedAt: Date | null;
  askerProfile: StoredPublicProfileSummary | null;
  recipientProfile: StoredPublicProfileSummary;
  deletedAt: Date | null;
  safetyFingerprintHash: string | null;
  ipHash: string | null;
  normalizedTextHash: string;
  createdAt: Date;
}

export interface StoredThreadItemAdminTarget {
  type: "thread_item";
  id: string;
  publicId: string;
  threadId: string;
  threadPublicId: string;
  questionId: string;
  initialQuestionId: string;
  answerText: string;
  displayQuestionText: string | null;
  questionTextMode: "original" | "edited" | "hidden";
  status: "draft" | "published" | "unpublished" | "deleted";
  threadStatus: "draft" | "published" | "unpublished" | "deleted";
  initialItemStatus: "draft" | "published" | "unpublished" | "deleted";
  initialItemDeletedAt: Date | null;
  deletedAt: Date | null;
  deletedBy: "owner" | "admin" | null;
  publishedAt: Date | null;
  ownerProfile: StoredPublicProfileSummary & {
    isActive: boolean;
    userDeletedAt: Date | null;
  };
  createdAt: Date;
}

export interface StoredProfileAdminTarget {
  type: "profile";
  id: string;
  userId: string;
  username: string;
  displayName: string;
  bio: string | null;
  isActive: boolean;
  userDeletedAt: Date | null;
  createdAt: Date;
}

export interface StoredAdminReport {
  report: StoredAdminReportRecord;
  target: StoredAdminTarget | undefined;
}

export interface StoredRelatedReport {
  id: string;
  reason: AdminReportReason;
  status: AdminReportStatus;
  createdAt: Date;
}

export interface StoredRelatedAdminAction {
  id: string;
  actionType: AdminActionType;
  notes: string | null;
  createdAt: Date;
}

export interface StoredQuestionSafetyCounts {
  sameSafetyFingerprintQuestionCount: number;
  sameIpQuestionCount: number;
  sameNormalizedTextQuestionCount: number;
}

export interface StoredReportRelatedActivity {
  reports: StoredRelatedReport[];
  adminActions: StoredRelatedAdminAction[];
  questionSafetyCounts: StoredQuestionSafetyCounts | undefined;
}

export interface AdminReportLoaderStore {
  countReportsByStatus(): Promise<Record<AdminQueueStatus, number>>;
  findReportById(reportId: string): Promise<StoredAdminReport | undefined>;
  findReportsByStatus(params: {
    cursor: AdminReportCursor | undefined;
    limit: number;
    status: AdminQueueStatus;
  }): Promise<StoredAdminReport[]>;
  findRelatedActivity(report: StoredAdminReport): Promise<StoredReportRelatedActivity>;
}

export interface AdminReportQueueItemView {
  id: string;
  reason: AdminReportReason;
  status: AdminReportStatus;
  targetType: AdminReportTargetType;
  targetLabel: string;
  targetStatus: string;
  contentPreview: string;
  detailsPreview: string | null;
  metadata: string[];
  createdAt: string;
}

export interface AdminReportQueueViewData {
  status: AdminQueueStatus;
  counts: Record<AdminQueueStatus, number>;
  reports: AdminReportQueueItemView[];
  nextCursor: string | undefined;
}

export type AdminReportTargetDetailView =
  | {
      type: "question";
      label: string;
      status: string;
      text: string;
      identity: "guest_anonymous" | "account_anonymous" | "account_attributed";
      senderLabel: string;
      recipientProfile: PublicProfileView;
      deletedAt: string | null;
      createdAt: string;
    }
  | {
      type: "thread_item";
      label: string;
      status: string;
      answerText: string;
      questionText: string | null;
      ownerProfile: PublicProfileView;
      publicHref: string | null;
      deletedAt: string | null;
      deletedBy: "owner" | "admin" | null;
      publishedAt: string | null;
      createdAt: string;
    }
  | {
      type: "profile";
      label: string;
      status: string;
      username: string;
      displayName: string;
      bio: string | null;
      publicHref: string | null;
      createdAt: string;
    }
  | {
      type: "missing";
      label: string;
      status: "missing";
    };

export interface PublicProfileView {
  username: string;
}

export interface AdminReportDetailViewData {
  report: {
    id: string;
    reason: AdminReportReason;
    status: AdminReportStatus;
    details: string | null;
    targetType: AdminReportTargetType;
    reviewedAt: string | null;
    createdAt: string;
  };
  target: AdminReportTargetDetailView;
  availableActions: AdminActionType[];
  related: {
    sameTargetReports: {
      id: string;
      reason: AdminReportReason;
      status: AdminReportStatus;
      createdAt: string;
    }[];
    previousAdminActions: {
      id: string;
      actionType: AdminActionType;
      notes: string | null;
      createdAt: string;
    }[];
    questionSafetyCounts: StoredQuestionSafetyCounts | null;
  };
}

export type AdminReportDetailLoadResult =
  | {
      status: "found";
      detail: AdminReportDetailViewData;
    }
  | {
      status: "not_found";
    };

const ADMIN_REPORT_PAGE_SIZE = 20;

export async function loadAdminReportQueue({
  cursor,
  status,
  store = createDrizzleAdminReportLoaderStore(),
}: {
  cursor?: AdminReportCursor | undefined;
  status: AdminQueueStatus;
  store?: AdminReportLoaderStore;
}): Promise<AdminReportQueueViewData> {
  const [counts, reportsForStatus] = await Promise.all([
    store.countReportsByStatus(),
    store.findReportsByStatus({
      cursor,
      limit: ADMIN_REPORT_PAGE_SIZE + 1,
      status,
    }),
  ]);
  const pageReports = reportsForStatus.slice(0, ADMIN_REPORT_PAGE_SIZE);
  const lastReport = pageReports.at(-1);

  return {
    status,
    counts,
    reports: pageReports.map(toQueueItemView),
    nextCursor:
      reportsForStatus.length > ADMIN_REPORT_PAGE_SIZE &&
      lastReport !== undefined
        ? encodeAdminReportCursor({
            createdAt: lastReport.report.createdAt,
            id: lastReport.report.id,
          })
        : undefined,
  };
}

export async function loadAdminReportDetail({
  reportId,
  store = createDrizzleAdminReportLoaderStore(),
}: {
  reportId: string;
  store?: AdminReportLoaderStore;
}): Promise<AdminReportDetailLoadResult> {
  const report = await store.findReportById(reportId);

  if (report === undefined) {
    return { status: "not_found" };
  }

  const related = await store.findRelatedActivity(report);

  return {
    status: "found",
    detail: {
      report: {
        id: report.report.id,
        reason: report.report.reason,
        status: report.report.status,
        details: report.report.details,
        targetType: report.report.targetType,
        reviewedAt: report.report.reviewedAt?.toISOString() ?? null,
        createdAt: report.report.createdAt.toISOString(),
      },
      target: toTargetDetailView(report),
      availableActions: getAvailableAdminActions(report),
      related: {
        sameTargetReports: related.reports.map((relatedReport) => ({
          id: relatedReport.id,
          reason: relatedReport.reason,
          status: relatedReport.status,
          createdAt: relatedReport.createdAt.toISOString(),
        })),
        previousAdminActions: related.adminActions.map((action) => ({
          id: action.id,
          actionType: action.actionType,
          notes: action.notes,
          createdAt: action.createdAt.toISOString(),
        })),
        questionSafetyCounts: related.questionSafetyCounts ?? null,
      },
    },
  };
}

export function createDrizzleAdminReportLoaderStore(
  database: RuntimeDatabase = getRuntimeDatabase(),
): AdminReportLoaderStore {
  return {
    async countReportsByStatus() {
      const rows = await database
        .select({
          status: reports.status,
          count: count(),
        })
        .from(reports)
        .groupBy(reports.status);

      const counts = createEmptyStatusCounts();

      for (const row of rows) {
        counts[row.status] = row.count;
      }

      return counts;
    },
    async findReportById(reportId) {
      const [report] = await database
        .select(reportSelect)
        .from(reports)
        .where(eq(reports.id, reportId))
        .limit(1);

      return report === undefined
        ? undefined
        : resolveStoredAdminReport(database, report);
    },
    async findReportsByStatus({ cursor, limit, status }) {
      const cursorWhere =
        cursor === undefined
          ? undefined
          : or(
              lt(reports.createdAt, cursor.createdAt),
              and(
                eq(reports.createdAt, cursor.createdAt),
                lt(reports.id, cursor.id),
              ),
            );
      const reportRows = await database
        .select(reportQueueSelect)
        .from(reports)
        .where(and(eq(reports.status, status), cursorWhere))
        .orderBy(desc(reports.createdAt), desc(reports.id))
        .limit(limit);

      return resolveStoredAdminReports(database, reportRows);
    },
    async findRelatedActivity(report) {
      const [relatedReports, relatedAdminActions, questionSafetyCounts] =
        await Promise.all([
          findRelatedReports(database, report.report),
          findRelatedAdminActions(database, report.report),
          findQuestionSafetyCounts(database, report.target),
        ]);

      return {
        reports: relatedReports,
        adminActions: relatedAdminActions,
        questionSafetyCounts,
      };
    },
  };
}

export function getAvailableAdminActions(report: StoredAdminActionReport) {
  return adminActionValues.filter((actionType) =>
    isAdminActionAvailable({ actionType, report }),
  );
}

export function getAdminActionTargetReferences(
  report: StoredAdminActionReport,
): {
  targetUserId: string | null;
  targetProfileId: string | null;
  targetQuestionId: string | null;
  targetThreadItemId: string | null;
} {
  const target = report.target;

  if (target === undefined) {
    return {
      targetUserId: null,
      targetProfileId: null,
      targetQuestionId: null,
      targetThreadItemId: null,
    };
  }

  if (target.type === "question") {
    return {
      targetUserId: target.askerUserId,
      targetProfileId: target.askerProfileId,
      targetQuestionId: target.id,
      targetThreadItemId: null,
    };
  }

  if (target.type === "thread_item") {
    return {
      targetUserId: target.ownerProfile.userId,
      targetProfileId: target.ownerProfile.id,
      targetQuestionId: target.questionId,
      targetThreadItemId: target.id,
    };
  }

  return {
    targetUserId: target.userId,
    targetProfileId: target.id,
    targetQuestionId: null,
    targetThreadItemId: null,
  };
}

function toQueueItemView(report: StoredAdminReport): AdminReportQueueItemView {
  const target = toTargetQueueSummary(report);

  return {
    id: report.report.id,
    reason: report.report.reason,
    status: report.report.status,
    targetType: report.report.targetType,
    targetLabel: target.label,
    targetStatus: target.status,
    contentPreview: target.preview,
    detailsPreview: report.report.details
      ? createPreview(report.report.details, 120)
      : null,
    metadata: target.metadata,
    createdAt: report.report.createdAt.toISOString(),
  };
}

function toTargetQueueSummary(report: StoredAdminReport): {
  label: string;
  status: string;
  preview: string;
  metadata: string[];
} {
  const target = report.target;

  if (target === undefined) {
    return {
      label: "Missing target",
      status: "missing",
      preview: "The reported target no longer exists.",
      metadata: [],
    };
  }

  if (target.type === "question") {
    return {
      label: "Private question",
      status: target.deletedAt === null ? target.status : "deleted",
      preview: createPreview(target.originalText, 150),
      metadata: getQuestionMetadata(target),
    };
  }

  if (target.type === "thread_item") {
    return {
      label: `Public answer by @${target.ownerProfile.username}`,
      status: getThreadItemDisplayStatus(target),
      preview: createPreview(target.answerText, 150),
      metadata: [
        `Thread: ${formatThreadStatusLabel(target.threadStatus)}`,
        ...(target.deletedBy === null
          ? []
          : [
              target.deletedBy === "admin"
                ? "Removed by moderator"
                : "Deleted by author",
            ]),
      ],
    };
  }

  return {
    label: `Profile @${target.username}`,
    status: getProfileDisplayStatus(target),
    preview: createPreview(target.bio ?? target.displayName, 150),
    metadata: [
      target.userDeletedAt === null ? "Account active" : "Account deleted",
    ],
  };
}

function toTargetDetailView(report: StoredAdminReport): AdminReportTargetDetailView {
  const target = report.target;

  if (target === undefined) {
    return {
      type: "missing",
      label: "Missing target",
      status: "missing",
    };
  }

  if (target.type === "question") {
    return {
      type: "question",
      label: "Private question",
      status: target.deletedAt === null ? target.status : "deleted",
      text: target.originalText,
      identity: target.identityMode,
      senderLabel: getQuestionSenderLabel(target),
      recipientProfile: toPublicProfileView(target.recipientProfile),
      deletedAt: target.deletedAt?.toISOString() ?? null,
      createdAt: target.createdAt.toISOString(),
    };
  }

  if (target.type === "thread_item") {
    const isPubliclyViewable = isThreadItemPubliclyVisible(target);

    return {
      type: "thread_item",
      label: "Public answer",
      status: getThreadItemDisplayStatus(target),
      answerText: target.answerText,
      questionText: getPublicQuestionText(target),
      ownerProfile: toPublicProfileView(target.ownerProfile),
      publicHref: isPubliclyViewable
        ? `/${target.ownerProfile.username}/a/${target.threadPublicId}#item-${target.publicId}`
        : null,
      deletedAt: target.deletedAt?.toISOString() ?? null,
      deletedBy: target.deletedBy,
      publishedAt: target.publishedAt?.toISOString() ?? null,
      createdAt: target.createdAt.toISOString(),
    };
  }

  return {
    type: "profile",
    label: "Profile",
    status: getProfileDisplayStatus(target),
    username: target.username,
    displayName: target.displayName,
    bio: target.bio,
    publicHref:
      target.isActive && target.userDeletedAt === null
        ? `/${target.username}`
        : null,
    createdAt: target.createdAt.toISOString(),
  };
}

function isAdminActionAvailable({
  actionType,
  report,
}: {
  actionType: AdminActionType;
  report: StoredAdminActionReport;
}) {
  if (report.report.status !== "open") {
    return false;
  }

  if (actionType === "dismiss") {
    return true;
  }

  if (
    actionType === "warn" ||
    actionType === "suspend_7_days" ||
    actionType === "suspend_30_days" ||
    actionType === "permanent_suspension"
  ) {
    return hasActiveAccountForSanctions(report);
  }

  if (actionType === "hide_profile") {
    return isHideProfileActionAvailable(report);
  }

  return isRemovePublicContentAvailable(report);
}

function hasActiveAccountForSanctions(report: StoredAdminActionReport) {
  const target = report.target;

  if (target === undefined) {
    return false;
  }

  if (target.type === "question") {
    return target.askerUserId !== null && target.askerUserDeletedAt === null;
  }

  if (target.type === "thread_item") {
    return target.ownerProfile.userDeletedAt === null;
  }

  return target.userDeletedAt === null;
}

function isHideProfileActionAvailable(report: StoredAdminActionReport) {
  const target = report.target;

  if (target === undefined || target.type === "question") {
    return false;
  }

  if (target.type === "thread_item") {
    return (
      target.ownerProfile.isActive &&
      target.ownerProfile.userDeletedAt === null
    );
  }

  return target.isActive && target.userDeletedAt === null;
}

function isRemovePublicContentAvailable(report: StoredAdminActionReport) {
  const target = report.target;

  return target?.type === "thread_item" && isThreadItemPubliclyVisible(target);
}

function isThreadItemPubliclyVisible(target: {
  status: "draft" | "published" | "unpublished" | "deleted";
  threadStatus: "draft" | "published" | "unpublished" | "deleted";
  initialItemStatus: "draft" | "published" | "unpublished" | "deleted";
  initialItemDeletedAt: Date | null;
  deletedAt: Date | null;
  ownerProfile: {
    isActive: boolean;
    userDeletedAt: Date | null;
  };
}) {
  return (
    target.ownerProfile.isActive &&
    target.ownerProfile.userDeletedAt === null &&
    isPublicThreadItemVisible({
      threadStatus: target.threadStatus,
      initialItemStatus: target.initialItemStatus,
      initialItemDeletedAt: target.initialItemDeletedAt,
      itemStatus: target.status,
      itemDeletedAt: target.deletedAt,
    })
  );
}

function getQuestionMetadata(target: StoredQuestionAdminTarget) {
  return [
    // Do not expose per-row safety-signal presence. Generated questions have
    // null request fingerprints by design; rendering that absence would let
    // administrators infer the private AI provenance from a report DTO.
    target.askerUserId === null ? "Guest sender" : "Signed-in sender",
  ];
}

function getQuestionSenderLabel(target: StoredQuestionAdminTarget) {
  if (target.identityMode === "account_attributed" && target.askerProfile !== null) {
    return `@${target.askerProfile.username}`;
  }

  if (target.askerUserId !== null) {
    return "Signed-in anonymous sender";
  }

  return "Guest anonymous sender";
}

function getThreadItemDisplayStatus(target: StoredThreadItemAdminTarget) {
  if (target.deletedAt !== null) {
    return target.deletedBy === "admin" ? "removed_by_moderator" : "deleted";
  }

  if (target.status === "published" && !isThreadItemPubliclyVisible(target)) {
    return "hidden";
  }

  return target.status;
}

function getProfileDisplayStatus(target: StoredProfileAdminTarget) {
  if (target.userDeletedAt !== null) {
    return "deleted";
  }

  return target.isActive ? "active" : "inactive";
}

function formatThreadStatusLabel(
  status: StoredThreadItemAdminTarget["threadStatus"],
) {
  switch (status) {
    case "published":
      return "Published";
    case "draft":
      return "Draft";
    case "unpublished":
      return "Unpublished";
    case "deleted":
      return "Deleted";
  }
}

function getPublicQuestionText(target: StoredThreadItemAdminTarget) {
  if (target.questionTextMode === "hidden") {
    return null;
  }

  return target.displayQuestionText;
}

function toPublicProfileView(profile: StoredPublicProfileSummary): PublicProfileView {
  return {
    username: profile.username,
  };
}

function createPreview(value: string, maxLength: number) {
  const normalized = value.replace(/\s+/g, " ").trim();

  if (normalized.length <= maxLength) {
    return normalized;
  }

  return `${normalized.slice(0, Math.max(0, maxLength - 1)).trimEnd()}...`;
}

const reportSelect = {
  id: reports.id,
  targetType: reports.targetType,
  targetId: reports.targetId,
  reason: reports.reason,
  details: reports.details,
  status: reports.status,
  reviewedAt: reports.reviewedAt,
  createdAt: reports.createdAt,
};

const reportQueueSelect = {
  id: reports.id,
  targetType: reports.targetType,
  targetId: reports.targetId,
  reason: reports.reason,
  details: sql<string | null>`left(${reports.details}, 200)`,
  status: reports.status,
  reviewedAt: reports.reviewedAt,
  createdAt: reports.createdAt,
};

export async function findAdminReportForAction(
  database: RuntimeDatabase,
  reportId: string,
): Promise<StoredAdminActionReport | undefined> {
  const [report] = await database
    .select({
      id: reports.id,
      targetType: reports.targetType,
      targetId: reports.targetId,
      status: reports.status,
    })
    .from(reports)
    .where(eq(reports.id, reportId))
    .limit(1);

  if (report === undefined) {
    return undefined;
  }

  return {
    report,
    target: await findActionTarget(database, report.targetType, report.targetId),
  };
}

async function findActionTarget(
  database: RuntimeDatabase,
  targetType: AdminReportTargetType,
  targetId: string,
): Promise<StoredAdminActionTarget | undefined> {
  if (targetType === "question") {
    const askerUsers = alias(authUsers, "admin_action_asker_users");
    const [question] = await database
      .select({
        id: questions.id,
        askerUserId: questions.askerUserId,
        askerProfileId: questions.askerProfileId,
        askerUserDeletedAt: askerUsers.deletedAt,
      })
      .from(questions)
      .leftJoin(askerUsers, eq(askerUsers.id, questions.askerUserId))
      .where(eq(questions.id, targetId))
      .limit(1);

    return question === undefined ? undefined : { type: "question", ...question };
  }

  if (targetType === "thread_item") {
    const initialThreadItems = alias(threadItems, "admin_action_initial_items");
    const [item] = await database
      .select({
        id: threadItems.id,
        threadId: threadItems.threadId,
        questionId: threadItems.questionId,
        initialQuestionId: threads.initialQuestionId,
        status: threadItems.status,
        threadStatus: threads.status,
        initialItemStatus: initialThreadItems.status,
        initialItemDeletedAt: initialThreadItems.deletedAt,
        deletedAt: threadItems.deletedAt,
        ownerProfileId: profiles.id,
        ownerUserId: profiles.userId,
        ownerIsActive: profiles.isActive,
        ownerUserDeletedAt: authUsers.deletedAt,
      })
      .from(threadItems)
      .innerJoin(threads, eq(threads.id, threadItems.threadId))
      .innerJoin(profiles, eq(profiles.id, threads.ownerProfileId))
      .innerJoin(authUsers, eq(authUsers.id, profiles.userId))
      .leftJoin(
        initialThreadItems,
        and(
          eq(initialThreadItems.threadId, threads.id),
          eq(initialThreadItems.questionId, threads.initialQuestionId),
        ),
      )
      .where(eq(threadItems.id, targetId))
      .limit(1);

    return item === undefined
      ? undefined
      : {
          type: "thread_item",
          id: item.id,
          threadId: item.threadId,
          questionId: item.questionId,
          initialQuestionId: item.initialQuestionId,
          status: item.status,
          threadStatus: item.threadStatus,
          initialItemStatus: item.initialItemStatus ?? "deleted",
          initialItemDeletedAt: item.initialItemDeletedAt ?? null,
          deletedAt: item.deletedAt,
          ownerProfile: {
            id: item.ownerProfileId,
            userId: item.ownerUserId,
            isActive: item.ownerIsActive,
            userDeletedAt: item.ownerUserDeletedAt,
          },
        };
  }

  const [profile] = await database
    .select({
      id: profiles.id,
      userId: profiles.userId,
      isActive: profiles.isActive,
      userDeletedAt: authUsers.deletedAt,
    })
    .from(profiles)
    .innerJoin(authUsers, eq(authUsers.id, profiles.userId))
    .where(eq(profiles.id, targetId))
    .limit(1);

  return profile === undefined ? undefined : { type: "profile", ...profile };
}

async function resolveStoredAdminReport(
  database: RuntimeDatabase,
  report: StoredAdminReportRecord,
): Promise<StoredAdminReport> {
  return {
    report,
    target: await findStoredTarget(database, report),
  };
}

async function resolveStoredAdminReports(
  database: RuntimeDatabase,
  reportRows: StoredAdminReportRecord[],
): Promise<StoredAdminReport[]> {
  if (reportRows.length === 0) {
    return [];
  }

  const questionIds = collectUniqueTargetIds(reportRows, "question");
  const threadItemIds = collectUniqueTargetIds(reportRows, "thread_item");
  const profileIds = collectUniqueTargetIds(reportRows, "profile");

  const [questionMap, threadItemMap, profileMap] = await Promise.all([
    findQuestionTargetsByIds(database, questionIds, { previewOnly: true }),
    findThreadItemTargetsByIds(database, threadItemIds, { previewOnly: true }),
    findProfileTargetsByIds(database, profileIds, { previewOnly: true }),
  ]);

  return reportRows.map((report) => ({
    report,
    target:
      report.targetType === "question"
        ? questionMap.get(report.targetId)
        : report.targetType === "thread_item"
          ? threadItemMap.get(report.targetId)
          : profileMap.get(report.targetId),
  }));
}

function collectUniqueTargetIds(
  reportRows: StoredAdminReportRecord[],
  targetType: AdminReportTargetType,
) {
  const ids = new Set<string>();

  for (const report of reportRows) {
    if (report.targetType === targetType) {
      ids.add(report.targetId);
    }
  }

  return [...ids];
}

async function findStoredTarget(
  database: RuntimeDatabase,
  report: StoredAdminReportRecord,
) {
  if (report.targetType === "question") {
    return (
      await findQuestionTargetsByIds(database, [report.targetId], {
        previewOnly: false,
      })
    ).get(report.targetId);
  }

  if (report.targetType === "thread_item") {
    return (
      await findThreadItemTargetsByIds(database, [report.targetId], {
        previewOnly: false,
      })
    ).get(report.targetId);
  }

  return (
    await findProfileTargetsByIds(database, [report.targetId], {
      previewOnly: false,
    })
  ).get(report.targetId);
}

async function findQuestionTargetsByIds(
  database: RuntimeDatabase,
  questionIds: string[],
  { previewOnly }: { previewOnly: boolean },
): Promise<Map<string, StoredQuestionAdminTarget>> {
  const result = new Map<string, StoredQuestionAdminTarget>();

  if (questionIds.length === 0) {
    return result;
  }

  const askerProfiles = alias(profiles, "admin_question_asker_profiles");
  const askerUsers = alias(authUsers, "admin_question_asker_users");
  const recipientProfiles = alias(profiles, "admin_question_recipient_profiles");

  const rows = await database
    .select({
      id: questions.id,
      publicId: questions.publicId,
      status: questions.status,
      originalText: previewOnly
        ? sql<string>`left(${questions.originalText}, 200)`
        : questions.originalText,
      identityMode: questions.identityMode,
      askerUserId: questions.askerUserId,
      askerProfileId: questions.askerProfileId,
      askerUserDeletedAt: askerUsers.deletedAt,
      askerProfileUserId: askerProfiles.userId,
      askerProfileUsername: askerProfiles.username,
      recipientProfileId: recipientProfiles.id,
      recipientUserId: recipientProfiles.userId,
      recipientProfileUsername: recipientProfiles.username,
      deletedAt: questions.deletedAt,
      safetyFingerprintHash: questions.safetyFingerprintHash,
      ipHash: questions.ipHash,
      normalizedTextHash: questions.normalizedTextHash,
      createdAt: questions.createdAt,
    })
    .from(questions)
    .innerJoin(recipientProfiles, eq(recipientProfiles.id, questions.recipientProfileId))
    .leftJoin(askerProfiles, eq(askerProfiles.id, questions.askerProfileId))
    .leftJoin(askerUsers, eq(askerUsers.id, questions.askerUserId))
    .where(inArray(questions.id, questionIds));

  for (const question of rows) {
    result.set(question.id, {
      type: "question",
      id: question.id,
      publicId: question.publicId,
      status: question.status,
      originalText: question.originalText,
      identityMode: question.identityMode,
      askerUserId: question.askerUserId,
      askerProfileId: question.askerProfileId,
      askerUserDeletedAt: question.askerUserDeletedAt,
      askerProfile:
        question.askerProfileId === null ||
        question.askerProfileUserId === null ||
        question.askerProfileUsername === null
          ? null
          : {
              id: question.askerProfileId,
              userId: question.askerProfileUserId,
              username: question.askerProfileUsername,
            },
      recipientProfile: {
        id: question.recipientProfileId,
        userId: question.recipientUserId,
        username: question.recipientProfileUsername,
      },
      deletedAt: question.deletedAt,
      safetyFingerprintHash: question.safetyFingerprintHash,
      ipHash: question.ipHash,
      normalizedTextHash: question.normalizedTextHash,
      createdAt: question.createdAt,
    });
  }

  return result;
}

async function findThreadItemTargetsByIds(
  database: RuntimeDatabase,
  threadItemIds: string[],
  { previewOnly }: { previewOnly: boolean },
): Promise<Map<string, StoredThreadItemAdminTarget>> {
  const result = new Map<string, StoredThreadItemAdminTarget>();

  if (threadItemIds.length === 0) {
    return result;
  }

  const initialThreadItems = alias(threadItems, "admin_initial_thread_items");
  const rows = await database
    .select({
      id: threadItems.id,
      publicId: threadItems.publicId,
      threadId: threadItems.threadId,
      threadPublicId: threads.publicId,
      questionId: threadItems.questionId,
      initialQuestionId: threads.initialQuestionId,
      answerText: previewOnly
        ? sql<string>`left(${threadItems.answerText}, 200)`
        : threadItems.answerText,
      displayQuestionText: threadItems.displayQuestionText,
      questionTextMode: threadItems.questionTextMode,
      status: threadItems.status,
      threadStatus: threads.status,
      initialItemStatus: initialThreadItems.status,
      initialItemDeletedAt: initialThreadItems.deletedAt,
      deletedAt: threadItems.deletedAt,
      deletedBy: threadItems.deletedBy,
      publishedAt: threadItems.publishedAt,
      ownerProfileId: profiles.id,
      ownerUserId: profiles.userId,
      ownerUsername: profiles.username,
      ownerIsActive: profiles.isActive,
      ownerUserDeletedAt: authUsers.deletedAt,
      createdAt: threadItems.createdAt,
    })
    .from(threadItems)
    .innerJoin(threads, eq(threads.id, threadItems.threadId))
    .innerJoin(profiles, eq(profiles.id, threads.ownerProfileId))
    .innerJoin(authUsers, eq(authUsers.id, profiles.userId))
    .leftJoin(
      initialThreadItems,
      and(
        eq(initialThreadItems.threadId, threads.id),
        eq(initialThreadItems.questionId, threads.initialQuestionId),
      ),
    )
    .where(inArray(threadItems.id, threadItemIds));

  for (const item of rows) {
    result.set(item.id, {
      type: "thread_item",
      id: item.id,
      publicId: item.publicId,
      threadId: item.threadId,
      threadPublicId: item.threadPublicId,
      questionId: item.questionId,
      initialQuestionId: item.initialQuestionId,
      answerText: item.answerText,
      displayQuestionText: item.displayQuestionText,
      questionTextMode: item.questionTextMode,
      status: item.status,
      threadStatus: item.threadStatus,
      initialItemStatus: item.initialItemStatus ?? "deleted",
      initialItemDeletedAt: item.initialItemDeletedAt ?? null,
      deletedAt: item.deletedAt,
      deletedBy: item.deletedBy,
      publishedAt: item.publishedAt,
      ownerProfile: {
        id: item.ownerProfileId,
        userId: item.ownerUserId,
        username: item.ownerUsername,
        isActive: item.ownerIsActive,
        userDeletedAt: item.ownerUserDeletedAt,
      },
      createdAt: item.createdAt,
    });
  }

  return result;
}

async function findProfileTargetsByIds(
  database: RuntimeDatabase,
  profileIds: string[],
  { previewOnly }: { previewOnly: boolean },
): Promise<Map<string, StoredProfileAdminTarget>> {
  const result = new Map<string, StoredProfileAdminTarget>();

  if (profileIds.length === 0) {
    return result;
  }

  const rows = await database
    .select({
      id: profiles.id,
      userId: profiles.userId,
      username: profiles.username,
      displayName: profiles.displayName,
      bio: previewOnly ? sql<string | null>`left(${profiles.bio}, 200)` : profiles.bio,
      isActive: profiles.isActive,
      userDeletedAt: authUsers.deletedAt,
      createdAt: profiles.createdAt,
    })
    .from(profiles)
    .innerJoin(authUsers, eq(authUsers.id, profiles.userId))
    .where(inArray(profiles.id, profileIds));

  for (const profile of rows) {
    result.set(profile.id, {
      type: "profile",
      id: profile.id,
      userId: profile.userId,
      username: profile.username,
      displayName: profile.displayName,
      bio: profile.bio,
      isActive: profile.isActive,
      userDeletedAt: profile.userDeletedAt,
      createdAt: profile.createdAt,
    });
  }

  return result;
}

async function findRelatedReports(
  database: RuntimeDatabase,
  report: StoredAdminReportRecord,
): Promise<StoredRelatedReport[]> {
  return database
    .select({
      id: reports.id,
      reason: reports.reason,
      status: reports.status,
      createdAt: reports.createdAt,
    })
    .from(reports)
    .where(
      and(
        eq(reports.targetType, report.targetType),
        eq(reports.targetId, report.targetId),
      ),
    )
    .orderBy(desc(reports.createdAt))
    .limit(20);
}

async function findRelatedAdminActions(
  database: RuntimeDatabase,
  report: StoredAdminReportRecord,
): Promise<StoredRelatedAdminAction[]> {
  return database
    .select({
      id: adminActions.id,
      actionType: adminActions.actionType,
      notes: adminActions.notes,
      createdAt: adminActions.createdAt,
    })
    .from(adminActions)
    .where(
      and(
        eq(adminActions.reportTargetType, report.targetType),
        eq(adminActions.reportTargetId, report.targetId),
      ),
    )
    .orderBy(desc(adminActions.createdAt))
    .limit(20);
}

async function findQuestionSafetyCounts(
  database: RuntimeDatabase,
  target: StoredAdminTarget | undefined,
): Promise<StoredQuestionSafetyCounts | undefined> {
  if (target?.type !== "question") {
    return undefined;
  }

  const predicates = [
    eq(questions.normalizedTextHash, target.normalizedTextHash),
  ];

  if (target.safetyFingerprintHash !== null) {
    predicates.push(
      eq(questions.safetyFingerprintHash, target.safetyFingerprintHash),
    );
  }

  if (target.ipHash !== null) {
    predicates.push(eq(questions.ipHash, target.ipHash));
  }

  const [row] = await database
    .select({
      sameSafetyFingerprintQuestionCount:
        target.safetyFingerprintHash === null
          ? sql<number>`0`
          : sql<number>`count(*) filter (where ${questions.safetyFingerprintHash} = ${target.safetyFingerprintHash})::int`,
      sameIpQuestionCount:
        target.ipHash === null
          ? sql<number>`0`
          : sql<number>`count(*) filter (where ${questions.ipHash} = ${target.ipHash})::int`,
      sameNormalizedTextQuestionCount:
        sql<number>`count(*) filter (where ${questions.normalizedTextHash} = ${target.normalizedTextHash})::int`,
    })
    .from(questions)
    .where(or(...predicates));

  return {
    sameSafetyFingerprintQuestionCount:
      row?.sameSafetyFingerprintQuestionCount ?? 0,
    sameIpQuestionCount: row?.sameIpQuestionCount ?? 0,
    sameNormalizedTextQuestionCount: row?.sameNormalizedTextQuestionCount ?? 0,
  };
}

function createEmptyStatusCounts(): Record<AdminQueueStatus, number> {
  return {
    open: 0,
    reviewed: 0,
    actioned: 0,
    dismissed: 0,
  };
}

import type { AdminActionType } from "~/features/admin/validations/admin.validations";
import type {
  AdminReportReason,
  AdminReportStatus,
  AdminReportTargetType,
} from "~/features/admin/types/admin.types";

export const adminActionLabels: Record<AdminActionType, string> = {
  dismiss: "Dismiss report",
  warn: "Warn account",
  suspend_7_days: "Suspend for 7 days",
  suspend_30_days: "Suspend for 30 days",
  permanent_suspension: "Suspend permanently",
  hide_profile: "Hide profile",
  remove_public_content: "Remove public content",
};

export const adminActionDescriptions: Record<AdminActionType, string> = {
  dismiss: "Closes the report without changing the target account or content.",
  warn: "Records an official warning against the account without restricting access.",
  suspend_7_days: "Temporarily suspends account access for 7 days. Requires audit notes and confirmation.",
  suspend_30_days: "Temporarily suspends account access for 30 days. Requires audit notes and confirmation.",
  permanent_suspension: "Permanently disables account access. Requires audit notes and confirmation.",
  hide_profile: "Hides the profile and its public answers from public view. Requires confirmation.",
  remove_public_content: "Removes the reported answer from public threads. Requires audit notes and confirmation.",
};

export const reportReasonLabels: Record<AdminReportReason, string> = {
  harassment: "Harassment",
  hate: "Hate",
  threats: "Threats",
  sexual_content: "Sexual content",
  self_harm: "Self-harm",
  private_information: "Private information",
  impersonation: "Impersonation",
  spam_scam: "Spam or scam",
  other: "Other",
};

type ReportReasonSeverity = "urgent" | "elevated" | "standard";

export const reportReasonSeverity: Record<
  AdminReportReason,
  ReportReasonSeverity
> = {
  threats: "urgent",
  self_harm: "urgent",
  private_information: "urgent",
  harassment: "elevated",
  hate: "elevated",
  sexual_content: "elevated",
  impersonation: "standard",
  spam_scam: "standard",
  other: "standard",
};

export const reportStatusLabels: Record<AdminReportStatus, string> = {
  open: "Open",
  reviewed: "Reviewed",
  actioned: "Actioned",
  dismissed: "Dismissed",
};

export const targetTypeLabels: Record<AdminReportTargetType, string> = {
  question: "Question",
  thread_item: "Public answer",
  profile: "Profile",
};

export const questionIdentityLabels: Record<
  "guest_anonymous" | "account_anonymous" | "account_attributed",
  string
> = {
  guest_anonymous: "Guest anonymous",
  account_anonymous: "Account anonymous",
  account_attributed: "Attributed account",
};

export function isDestructiveAdminAction(actionType: AdminActionType): boolean {
  return (
    actionType === "permanent_suspension" ||
    actionType === "hide_profile" ||
    actionType === "remove_public_content"
  );
}

const targetStatusLabels: Record<string, string> = {
  active: "Active",
  answered: "Answered",
  deleted: "Deleted",
  draft: "Draft",
  filtered: "Filtered",
  hidden: "Hidden",
  inactive: "Inactive",
  inbox: "Inbox",
  missing: "Missing",
  published: "Published",
  removed_by_moderator: "Removed by moderator",
  unpublished: "Unpublished",
};

/** Formats stored target status identifiers cleanly without raw snake_case. */
export function formatTargetStatus(status: string): string {
  const mapped = targetStatusLabels[status];

  if (mapped !== undefined) {
    return mapped;
  }

  const normalized = status.replaceAll("_", " ").trim();

  if (normalized.length === 0) {
    return status;
  }

  return normalized.charAt(0).toUpperCase() + normalized.slice(1);
}

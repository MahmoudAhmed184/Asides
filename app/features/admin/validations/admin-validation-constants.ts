import {
  adminActionTypeValues,
  moderationReportStatusValues,
} from "~/db/schema/moderation-values";

export const adminQueueStatusValues = moderationReportStatusValues;
export const adminActionValues = adminActionTypeValues;

export type AdminQueueStatus = (typeof adminQueueStatusValues)[number];
export type AdminActionType = (typeof adminActionValues)[number];

export function requiresAdminActionNotes(actionType: AdminActionType) {
  return (
    actionType === "suspend_7_days" ||
    actionType === "suspend_30_days" ||
    actionType === "permanent_suspension" ||
    actionType === "remove_public_content"
  );
}

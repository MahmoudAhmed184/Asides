import { z } from "zod";

import {
  adminActionValues,
  adminQueueStatusValues,
  requiresAdminActionNotes,
  type AdminActionType,
  type AdminQueueStatus,
} from "~/features/admin/validations/admin-validation-constants";

export {
  adminActionValues,
  adminQueueStatusValues,
  requiresAdminActionNotes,
  type AdminActionType,
  type AdminQueueStatus,
};

export const adminQueueStatusSchema = z
  .enum(adminQueueStatusValues)
  .catch("open");

export const adminActionNotesSchema = z.preprocess(
  (value) =>
    typeof value === "string" && value.trim().length === 0 ? undefined : value,
  z
    .string()
    .trim()
    .max(1_000, "Notes must be 1,000 characters or fewer.")
    .optional(),
);

export const adminActionFormSchema = z
  .object({
    actionType: z.enum(adminActionValues, {
      error: "Choose a moderation action.",
    }),
    notes: adminActionNotesSchema,
  })
  .superRefine((value, context) => {
    if (
      requiresAdminActionNotes(value.actionType) &&
      value.notes === undefined
    ) {
      context.addIssue({
        code: "custom",
        message: "Notes are required for this action.",
        path: ["notes"],
      });
    }
  });

export type AdminActionSubmission = z.infer<typeof adminActionFormSchema>;

export function parseAdminQueueStatus(value: string | null) {
  return adminQueueStatusSchema.parse(value ?? "open");
}

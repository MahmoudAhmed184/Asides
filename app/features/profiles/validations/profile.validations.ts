import { z } from "zod";

export const publicQuestionIdentityValues = ["anonymous", "attributed"] as const;

export const publicQuestionSubmissionSchema = z.object({
  question: z
    .string()
    .trim()
    .min(1, "Enter a question.")
    .max(500, "Questions must be 500 characters or fewer."),
  identityMode: z.enum(publicQuestionIdentityValues, {
    error: "Choose how to ask this question.",
  }),
  timingToken: z.string().min(1, "Reload this page and try again."),
  website: z.string().optional(),
});

export type PublicQuestionIdentity = z.infer<
  typeof publicQuestionSubmissionSchema
>["identityMode"];

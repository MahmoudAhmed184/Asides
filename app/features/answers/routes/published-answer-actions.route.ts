import { data, redirect } from "react-router";

import { wantsToastResult } from "~/components/shared/toast-result/toast-result";
import { requireCompletedProfileSessionFromContext } from "~/features/auth/services/auth.service.server";
import {
  handlePublishedAnswerAction,
  type PublishedAnswerActionFieldErrors,
  type PublishedAnswerActionFormValues,
  type PublishedAnswerActionResult,
} from "~/features/answers/services/manage-published-answer.service.server";

import type { Route } from "./+types/published-answer-actions.route";

export type PublishedAnswerActionResponsePayload =
  | {
      status: "edited" | "unpublished" | "deleted" | "pinned" | "unpinned";
    }
  | {
      status: "invalid";
      values: { intent: PublishedAnswerActionFormValues["intent"] };
      fieldErrors: PublishedAnswerActionFieldErrors;
      formError: string;
    }
  | {
      status: "denied";
      values: { intent: PublishedAnswerActionFormValues["intent"] };
      formError: string;
    };

interface PublishedAnswerActionRouteData {
  publishedAnswer: PublishedAnswerActionResponsePayload;
}

export function loader() {
  return redirect("/feed");
}

export async function action({ context, params, request }: Route.ActionArgs) {
  const session = requireCompletedProfileSessionFromContext(context);

  if (session instanceof Response) {
    return session;
  }

  const formData = await request.formData();
  const result = await handlePublishedAnswerAction({
    formData,
    session,
    threadItemPublicId: params.threadItemPublicId,
  });

  if (isSuccessfulPublishedAnswerAction(result)) {
    if (wantsToastResult(formData)) {
      return data<PublishedAnswerActionRouteData>({
        publishedAnswer: { status: result.status },
      });
    }

    return redirect(result.redirectTo);
  }

  return data<PublishedAnswerActionRouteData>(
    {
      publishedAnswer:
        result.status === "invalid"
          ? {
              status: "invalid",
              values: { intent: result.values.intent },
              fieldErrors: result.fieldErrors,
              formError: result.formError,
            }
          : {
              status: "denied",
              values: { intent: result.values.intent },
              formError: result.formError,
            },
    },
    { status: getPublishedAnswerActionResponseStatus(result) },
  );
}

function isSuccessfulPublishedAnswerAction(
  result: PublishedAnswerActionResult,
): result is Extract<
  PublishedAnswerActionResult,
  { status: "deleted" | "edited" | "pinned" | "unpublished" | "unpinned" }
> {
  return (
    result.status === "edited" ||
    result.status === "unpublished" ||
    result.status === "deleted" ||
    result.status === "pinned" ||
    result.status === "unpinned"
  );
}

function getPublishedAnswerActionResponseStatus(
  result: PublishedAnswerActionResult,
) {
  switch (result.status) {
    case "invalid":
      return 400;
    case "denied":
      if (result.reason === "not_found") {
        return 404;
      }

      if (result.reason === "pin_limit") {
        return 409;
      }

      return 403;
    case "deleted":
    case "edited":
    case "pinned":
    case "unpublished":
    case "unpinned":
      return 303;
  }
}

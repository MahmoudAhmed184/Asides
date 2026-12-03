import { data, redirect } from "react-router";

import { wantsToastResult } from "~/components/shared/toast-result/toast-result";
import { requireCompletedProfileSessionFromContext } from "~/features/auth/services/auth.service.server";
import {
  handleLikeAction,
  type LikeActionResult,
} from "~/features/social/services/like.service.server";

import type { Route } from "./+types/like.action.route";

export type LikeActionResponsePayload =
  | { status: "liked" | "unliked" }
  | { status: "invalid" | "denied"; formError: string };

interface LikeActionRouteData {
  like: LikeActionResponsePayload;
}

export function loader() {
  return redirect("/feed");
}

export async function action({ context, request }: Route.ActionArgs) {
  const session = requireCompletedProfileSessionFromContext(context);

  if (session instanceof Response) {
    return session;
  }

  const formData = await request.formData();
  const result = await handleLikeAction({
    formData,
    session,
  });

  if (isSuccessfulLikeAction(result)) {
    if (wantsToastResult(formData)) {
      return data<LikeActionRouteData>({ like: { status: result.status } });
    }

    return redirect(result.redirectTo);
  }

  return data<LikeActionRouteData>(
    { like: { status: result.status, formError: result.formError } },
    { status: getLikeActionResponseStatus(result) },
  );
}

function isSuccessfulLikeAction(
  result: LikeActionResult,
): result is Extract<LikeActionResult, { status: "liked" | "unliked" }> {
  return result.status === "liked" || result.status === "unliked";
}

function getLikeActionResponseStatus(result: LikeActionResult) {
  switch (result.status) {
    case "invalid":
      return 400;
    case "denied":
      if (result.reason === "not_found") {
        return 404;
      }

      return result.reason === "rate_limited" ? 429 : 403;
    case "liked":
    case "unliked":
      return 303;
  }
}

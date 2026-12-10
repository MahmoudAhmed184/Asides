import {
  data,
  type ShouldRevalidateFunctionArgs,
  useActionData,
} from "react-router";

import type { Route } from "./+types/filtered.route";
import { ActionToast } from "~/components/shared/action-toast/action-toast";
import { isAnswerModalOnlySearchParamChange } from "~/features/answers/answer-modal";
import {
  isSessionSuspended,
  requireCompletedProfileSessionFromContext,
} from "~/features/auth/services/auth.service.server";
import { InboxList } from "~/features/inbox/components/inbox-list";
import { InboxWorkflowShell } from "~/features/inbox/components/inbox-workflow-nav";
import type { InboxActionResponsePayload } from "~/features/inbox/routes/inbox.route";
import {
  handleInboxAction,
  type InboxActionResult,
} from "~/features/inbox/services/inbox-actions.service.server";
import { loadInboxFolder } from "~/features/inbox/queries/inbox.queries.server";
import {
  useBroadcastSyncOnSuccess,
  useRealtimeRouteData,
} from "~/features/notifications/use-realtime-route-data";
import { isThreadModalOnlySearchParamChange } from "~/features/threads/thread-modal";

interface FilteredRouteActionData {
  inbox: InboxActionResponsePayload;
}

export async function loader({ context }: Route.LoaderArgs) {
  const session = requireCompletedProfileSessionFromContext(context);

  if (session instanceof Response) {
    return session;
  }

  const folder = await loadInboxFolder({ folder: "filtered", session });

  return {
    questions: folder.questions,
    isSuspended: isSessionSuspended(session),
  };
}

export async function action({ context, request }: Route.ActionArgs) {
  const session = requireCompletedProfileSessionFromContext(context);

  if (session instanceof Response) {
    return session;
  }

  const result = await handleInboxAction({
    formData: await request.formData(),
    session,
  });

  return data<FilteredRouteActionData>(
    {
      inbox:
        result.status === "invalid" || result.status === "denied"
          ? {
              status: result.status,
              ...(result.formError === undefined
                ? {}
                : { formError: result.formError }),
            }
          : { status: result.status },
    },
    { status: getInboxActionResponseStatus(result) },
  );
}

export function meta() {
  return [{ title: "Filtered questions | Asides" }];
}

export function shouldRevalidate({
  currentUrl,
  defaultShouldRevalidate,
  formAction,
  nextUrl,
}: ShouldRevalidateFunctionArgs) {
  if (formAction !== undefined) {
    return isFilteredRelevantAction(formAction)
      ? defaultShouldRevalidate
      : false;
  }

  if (
    isAnswerModalOnlySearchParamChange(currentUrl, nextUrl) ||
    isThreadModalOnlySearchParamChange(currentUrl, nextUrl)
  ) {
    return false;
  }

  if (
    currentUrl.pathname === nextUrl.pathname &&
    currentUrl.search === nextUrl.search
  ) {
    return false;
  }

  return defaultShouldRevalidate;
}

function isFilteredRelevantAction(formAction: string) {
  const pathname = getActionPathname(formAction);

  if (
    pathname === "/likes" ||
    pathname === "/follows" ||
    pathname === "/reports" ||
    pathname === "/notifications" ||
    pathname.startsWith("/settings/") ||
    pathname.startsWith("/answers/")
  ) {
    return false;
  }

  return true;
}

function getActionPathname(formAction: string) {
  try {
    return new URL(formAction, "http://localhost").pathname;
  } catch {
    return formAction;
  }
}

export default function FilteredRoute({ loaderData }: Route.ComponentProps) {
  const actionData = useActionData<typeof action>();
  const liveLoaderData = useRealtimeRouteData({
    href: "/filtered",
    loaderData,
  });

  useBroadcastSyncOnSuccess(
    actionData?.inbox,
    actionData?.inbox.status === "deleted" ||
      actionData?.inbox.status === "restored",
  );

  return (
    <InboxWorkflowShell
      active="filtered"
      counts={{ filtered: liveLoaderData.questions.length }}
      description="Questions held outside the inbox by muted phrases or safety checks."
      locked={liveLoaderData.isSuspended}
    >
      <ActionToast
        message={getInboxErrorToastMessage(actionData?.inbox)}
        tone="error"
        trigger={actionData?.inbox}
      />

      <InboxList
        disabled={liveLoaderData.isSuspended}
        folder="filtered"
        questions={liveLoaderData.questions}
      />
    </InboxWorkflowShell>
  );
}

function getInboxErrorToastMessage(
  result: InboxActionResponsePayload | undefined,
) {
  if (result?.status === "invalid" || result?.status === "denied") {
    return result.formError;
  }

  return undefined;
}

function getInboxActionResponseStatus(result: InboxActionResult) {
  switch (result.status) {
    case "deleted":
    case "restored":
    case "blocked":
    case "reported":
    case "reported_and_blocked":
      return 200;
    case "invalid":
      return 400;
    case "denied":
      if (result.reason === "not_found") {
        return 404;
      }

      if (result.reason === "already_deleted" || result.reason === "closed") {
        return 409;
      }

      return 403;
  }
}

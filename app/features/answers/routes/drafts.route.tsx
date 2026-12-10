import {
  data,
  type ShouldRevalidateFunctionArgs,
  useActionData,
} from "react-router";

import { ActionToast } from "~/components/shared/action-toast/action-toast";
import { isAnswerModalOnlySearchParamChange } from "~/features/answers/answer-modal";
import { DraftsList } from "~/features/answers/components/drafts-list";
import { loadDraftAnswers } from "~/features/answers/services/answer.service.server";
import {
  isSessionSuspended,
  requireCompletedProfileSessionFromContext,
} from "~/features/auth/services/auth.service.server";
import { InboxWorkflowShell } from "~/features/inbox/components/inbox-workflow-nav";
import type { InboxActionResponsePayload } from "~/features/inbox/routes/inbox.route";
import {
  handleInboxAction,
  type InboxActionResult,
} from "~/features/inbox/services/inbox-actions.service.server";
import {
  useBroadcastSyncOnSuccess,
  useRealtimeRouteData,
} from "~/features/notifications/use-realtime-route-data";
import { isThreadModalOnlySearchParamChange } from "~/features/threads/thread-modal";

import type { Route } from "./+types/drafts.route";

export async function loader({ context }: Route.LoaderArgs) {
  const session = requireCompletedProfileSessionFromContext(context);

  if (session instanceof Response) {
    return session;
  }

  return {
    drafts: await loadDraftAnswers({ session }),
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

  return data<{ draft: InboxActionResponsePayload }>(
    {
      draft:
        result.status === "invalid" || result.status === "denied"
          ? {
              status: result.status,
              ...(result.formError === undefined
                ? {}
                : { formError: result.formError }),
            }
          : { status: result.status },
    },
    { status: getDraftActionResponseStatus(result) },
  );
}

export function meta() {
  return [{ title: "Drafts | Asides" }];
}

export function shouldRevalidate({
  currentUrl,
  defaultShouldRevalidate,
  formAction,
  nextUrl,
}: ShouldRevalidateFunctionArgs) {
  if (formAction !== undefined) {
    return isDraftsRelevantAction(formAction) ? defaultShouldRevalidate : false;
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

function isDraftsRelevantAction(formAction: string) {
  const pathname = getActionPathname(formAction);

  if (
    pathname === "/likes" ||
    pathname === "/follows" ||
    pathname === "/reports" ||
    pathname === "/notifications" ||
    pathname.startsWith("/settings/")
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

export default function DraftsRoute({ loaderData }: Route.ComponentProps) {
  const actionData = useActionData<typeof action>();
  const liveLoaderData = useRealtimeRouteData({
    href: "/drafts",
    loaderData,
  });

  useBroadcastSyncOnSuccess(
    actionData?.draft,
    actionData?.draft.status === "deleted",
  );

  return (
    <InboxWorkflowShell
      active="drafts"
      counts={{ drafts: liveLoaderData.drafts.drafts.length }}
      description={`Continue private drafts before publishing them to @${liveLoaderData.drafts.profile.username}.`}
      locked={liveLoaderData.isSuspended}
    >
      <ActionToast
        message={getDraftActionMessage(actionData?.draft)}
        tone={actionData?.draft.status === "deleted" ? "success" : "error"}
        trigger={actionData?.draft}
      />
      <DraftsList
        disabled={liveLoaderData.isSuspended}
        drafts={liveLoaderData.drafts.drafts}
      />
    </InboxWorkflowShell>
  );
}

function getDraftActionResponseStatus(result: InboxActionResult) {
  if (result.status === "invalid") {
    return 400;
  }

  if (result.status === "denied") {
    return result.reason === "not_found" ? 404 : 409;
  }

  return 200;
}

function getDraftActionMessage(
  result: InboxActionResponsePayload | undefined,
) {
  if (result === undefined) {
    return undefined;
  }

  if (result.status === "invalid" || result.status === "denied") {
    return result.formError;
  }

  return result.status === "deleted" ? "Draft discarded." : "Draft updated.";
}

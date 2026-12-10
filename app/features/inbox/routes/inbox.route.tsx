import {
  data,
  type ShouldRevalidateFunctionArgs,
  useActionData,
} from "react-router";

import type { Route } from "./+types/inbox.route";
import { ActionToast } from "~/components/shared/action-toast/action-toast";
import { isAnswerModalOnlySearchParamChange } from "~/features/answers/answer-modal";
import {
  isSessionSuspended,
  requireCompletedProfileSessionFromContext,
} from "~/features/auth/services/auth.service.server";
import { InboxList } from "~/features/inbox/components/inbox-list";
import { InboxWorkflowShell } from "~/features/inbox/components/inbox-workflow-nav";
import {
  InboxQuestionGenerationDialog,
} from "~/features/question-generation/components/inbox-question-generation-dialog";
import { QUESTION_GENERATION_MODEL_LABELS } from "~/features/question-generation/question-generation.constants";
import { loadQuestionGenerationSettings } from "~/features/question-generation/question-generation-settings.service.server";
import {
  handleInboxAction,
  type InboxActionResult,
} from "~/features/inbox/services/inbox-actions.service.server";
import { loadInboxFolder } from "~/features/inbox/queries/inbox.queries.server";
import { handleInboxGenerationAction } from "~/features/inbox/services/inbox-generation-action.server";
import {
  useBroadcastSyncOnSuccess,
  useRealtimeRouteData,
} from "~/features/notifications/use-realtime-route-data";
import { isThreadModalOnlySearchParamChange } from "~/features/threads/thread-modal";
import { requireTrustedMutationOrigin } from "~/lib/request-origin.server";

export type InboxActionResponsePayload =
  | {
      status:
        | "deleted"
        | "restored"
        | "blocked"
        | "reported"
        | "reported_and_blocked";
    }
  | {
      status: "invalid" | "denied";
      formError?: string | undefined;
    };

interface InboxRouteActionData {
  inbox: InboxActionResponsePayload;
  generation?: never;
}

export async function loader({ context }: Route.LoaderArgs) {
  const session = requireCompletedProfileSessionFromContext(context);

  if (session instanceof Response) {
    return session;
  }

  const [folder, settings] = await Promise.all([
    loadInboxFolder({ folder: "inbox", session }),
    loadQuestionGenerationSettings({ session }),
  ]);

  return {
    questions: folder.questions,
    generation: {
      activeModelLabel: QUESTION_GENERATION_MODEL_LABELS[settings.modelPreference],
      connected: settings.connected,
      disclosureAcknowledged: settings.disclosureAcknowledged,
    },
    isSuspended: isSessionSuspended(session),
  };
}

export async function action({ context, request }: Route.ActionArgs) {
  const originResponse = requireTrustedMutationOrigin(request);

  if (originResponse !== undefined) {
    return originResponse;
  }

  const session = requireCompletedProfileSessionFromContext(context);

  if (session instanceof Response) {
    return session;
  }

  const formData = await request.formData();

  if (formData.get("intent") === "generate_questions") {
    return handleInboxGenerationAction({ formData, session });
  }

  const result = await handleInboxAction({ formData, session });

  return data<InboxRouteActionData>(
    { inbox: toInboxActionResponsePayload(result) },
    { status: getInboxActionResponseStatus(result) },
  );
}

export function meta() {
  return [{ title: "Inbox | Asides" }];
}

export function shouldRevalidate({
  currentUrl,
  defaultShouldRevalidate,
  formAction,
  nextUrl,
}: ShouldRevalidateFunctionArgs) {
  if (formAction !== undefined) {
    return isInboxRelevantAction(formAction) ? defaultShouldRevalidate : false;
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

function isInboxRelevantAction(formAction: string) {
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

function toInboxActionResponsePayload(
  result: InboxActionResult,
): InboxActionResponsePayload {
  if (result.status === "invalid" || result.status === "denied") {
    return {
      status: result.status,
      ...(result.formError === undefined ? {} : { formError: result.formError }),
    };
  }

  return { status: result.status };
}

export default function InboxRoute({ loaderData }: Route.ComponentProps) {
  const actionData = useActionData<typeof action>();
  const liveLoaderData = useRealtimeRouteData({
    href: "/inbox",
    loaderData,
  });

  useBroadcastSyncOnSuccess(
    actionData?.inbox,
    actionData?.inbox?.status === "deleted" ||
      actionData?.inbox?.status === "restored",
  );

  return (
    <InboxFolderPage
      actionResult={actionData?.inbox}
      count={liveLoaderData.questions.length}
      description="Private questions that need attention."
      disabled={liveLoaderData.isSuspended}
      folder="inbox"
      generation={liveLoaderData.generation}
      questions={liveLoaderData.questions}
    />
  );
}

function InboxFolderPage({
  actionResult,
  count,
  description,
  disabled,
  folder,
  generation,
  questions,
}: {
  actionResult: InboxActionResponsePayload | undefined;
  count: number;
  description: string;
  disabled: boolean;
  folder: "inbox";
  generation: Route.ComponentProps["loaderData"]["generation"];
  questions: Route.ComponentProps["loaderData"]["questions"];
}) {
  return (
    <InboxWorkflowShell
      actions={
        <InboxQuestionGenerationDialog
          availability={generation}
          disabled={disabled}
        />
      }
      active="inbox"
      counts={{ inbox: count }}
      description={description}
      locked={disabled}
    >
      <ActionToast
        message={getInboxErrorToastMessage(actionResult)}
        tone="error"
        trigger={actionResult}
      />

      <InboxList disabled={disabled} folder={folder} questions={questions} />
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

import {
  data,
  useActionData,
  useOutletContext,
  type ShouldRevalidateFunctionArgs,
} from "react-router";

import type { Route } from "./+types/question-generation.route";
import { requireCompletedProfileSessionFromContext } from "~/features/auth/services/auth.service.server";
import { QuestionGenerationSettingsForm } from "~/features/settings/components/question-generation-settings-form";
import {
  loadQuestionGenerationSettings,
  submitQuestionGenerationSettings,
  type QuestionGenerationSettingsSubmissionResult,
} from "~/features/question-generation/question-generation-settings.service.server";
import type { SettingsRouteContext } from "~/features/settings/types/settings.types";
import { requireTrustedMutationOrigin } from "~/lib/request-origin.server";

interface QuestionGenerationSettingsActionData {
  questionGeneration: QuestionGenerationSettingsSubmissionResult;
}

export async function loader(
  { context }: Route.LoaderArgs,
  loadSettings = loadQuestionGenerationSettings,
) {
  const session = requireCompletedProfileSessionFromContext(context);

  if (session instanceof Response) {
    return session;
  }

  return {
    settings: await loadSettings({ session }),
  };
}

export function shouldRevalidate({
  actionStatus,
  defaultShouldRevalidate,
}: ShouldRevalidateFunctionArgs) {
  if (actionStatus !== undefined && actionStatus >= 400) {
    return false;
  }

  return defaultShouldRevalidate;
}

export async function action(
  { context, request }: Route.ActionArgs,
  submitSettings = submitQuestionGenerationSettings,
) {
  const originResponse = requireTrustedMutationOrigin(request);

  if (originResponse !== undefined) {
    return originResponse;
  }

  const session = requireCompletedProfileSessionFromContext(context);

  if (session instanceof Response) {
    return session;
  }

  const result = await submitSettings({
    formData: await request.formData(),
    session,
  });

  return data<QuestionGenerationSettingsActionData>(
    { questionGeneration: result },
    {
      status: getQuestionGenerationSettingsResponseStatus(result),
      ...(result.status !== "rate_limited" || result.retryAfterSeconds === undefined
        ? {}
        : { headers: { "Retry-After": String(result.retryAfterSeconds) } }),
    },
  );
}

export function meta() {
  return [{ title: "Questions | Askora" }];
}

export default function QuestionGenerationSettingsRoute({
  loaderData,
}: Route.ComponentProps) {
  const actionData = useActionData<typeof action>();
  const { isSuspended } = useOutletContext<SettingsRouteContext>();

  return (
    <QuestionGenerationSettingsForm
      disabled={isSuspended}
      key={getQuestionGenerationSettingsFormKey(actionData?.questionGeneration)}
      result={actionData?.questionGeneration}
      settings={loaderData.settings}
    />
  );
}

function getQuestionGenerationSettingsResponseStatus(
  result: QuestionGenerationSettingsSubmissionResult,
) {
  if (
    result.status === "credential_connected" ||
    result.status === "credential_replaced" ||
    result.status === "credential_disconnected" ||
    result.status === "preferences_saved" ||
    result.status === "disclosure_acknowledged"
  ) {
    return 200;
  }

  if (result.status === "suspended") {
    return 403;
  }

  if (result.status === "rate_limited") {
    return 429;
  }

  if (
    result.status === "configuration_unavailable" ||
    result.status === "provider_unavailable"
  ) {
    return 503;
  }

  if (result.status === "provider_quota") {
    return 429;
  }

  if (
    result.status === "credential_invalid" ||
    result.status === "provider_permission" ||
    result.status === "provider_model_unavailable"
  ) {
    return 422;
  }

  return 400;
}

function getQuestionGenerationSettingsFormKey(
  result: QuestionGenerationSettingsSubmissionResult | undefined,
) {
  if (result === undefined) {
    return "loaded";
  }

  return [
    "action",
    result.status,
    result.values.intent,
    result.values.modelPreference,
    result.values.questionInterests.join("\n"),
    String(result.values.acknowledgeDisclosure),
  ].join(":");
}

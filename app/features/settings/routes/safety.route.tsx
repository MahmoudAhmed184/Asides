import {
  data,
  useActionData,
  useOutletContext,
  type ShouldRevalidateFunctionArgs,
} from "react-router";

import type { Route } from "./+types/safety.route";
import { requireCompletedProfileSessionFromContext } from "~/features/auth/services/auth.service.server";
import { SafetySettingsForm } from "~/features/settings/components/safety-settings-form";
import {
  loadSafetySettings,
  submitSafetySettings,
  type SafetySettingsSubmissionResult,
  type SafetySettingsViewData,
} from "~/features/settings/services/safety-settings.service.server";
import type { SettingsRouteContext } from "~/features/settings/types/settings.types";

interface SafetySettingsActionData {
  safety: SafetySettingsSubmissionResult;
}

export async function loader({ context }: Route.LoaderArgs) {
  const session = requireCompletedProfileSessionFromContext(context);

  if (session instanceof Response) {
    return session;
  }

  return {
    settings: await loadSafetySettings({ session }),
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

export async function action({ context, request }: Route.ActionArgs) {
  const session = requireCompletedProfileSessionFromContext(context);

  if (session instanceof Response) {
    return session;
  }

  const result = await submitSafetySettings({
    formData: await request.formData(),
    session,
  });

  return data<SafetySettingsActionData>(
    { safety: result },
    { status: getSafetySettingsResponseStatus(result) },
  );
}

export function meta() {
  return [{ title: "Safety settings | Asides" }];
}

export default function SafetySettingsRoute({
  loaderData,
}: Route.ComponentProps) {
  const actionData = useActionData<typeof action>();
  const { isSuspended } = useOutletContext<SettingsRouteContext>();

  return (
    <SafetySettingsForm
      disabled={isSuspended}
      key={getSafetySettingsFormKey(actionData?.safety, loaderData.settings)}
      result={actionData?.safety}
      settings={loaderData.settings}
    />
  );
}

function getSafetySettingsResponseStatus(
  result: SafetySettingsSubmissionResult,
) {
  switch (result.status) {
    case "safety_updated":
    case "muted_phrase_added":
    case "muted_phrase_duplicate":
    case "muted_phrase_removed":
    case "sender_unblocked":
      return 200;
    case "suspended":
      return 403;
    case "not_found":
      return 404;
    case "muted_phrase_limit":
    case "invalid":
      return 400;
  }
}

function getSafetySettingsFormKey(
  result: SafetySettingsSubmissionResult | undefined,
  settings: SafetySettingsViewData,
) {
  if (result === undefined) {
    return "loaded";
  }

  if (!("values" in result)) {
    return [
      "action",
      result.status,
      String(settings.acceptingQuestions),
      String(settings.mutedPhrases.length),
      String(settings.blocks.length),
    ].join(":");
  }

  return [
    "action",
    result.status,
    result.values.intent,
    String(result.values.acceptingQuestions),
    result.values.phrase,
    result.values.mutedPhraseId,
    result.values.blockId,
  ].join(":");
}

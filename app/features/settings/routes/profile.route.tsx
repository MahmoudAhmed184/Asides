import {
  data,
  useActionData,
  useOutletContext,
  type ShouldRevalidateFunctionArgs,
} from "react-router";

import type { Route } from "./+types/profile.route";
import { requireCompletedProfileSessionFromContext } from "~/features/auth/services/auth.service.server";
import { ProfileSettingsForm } from "~/features/settings/components/profile-settings-form";
import {
  loadProfileSettings,
  submitProfileSettings,
  type ProfileSettingsSubmissionResult,
  type ProfileSettingsViewData,
} from "~/features/settings/services/profile-settings.service.server";
import type { SettingsRouteContext } from "~/features/settings/types/settings.types";

interface ProfileSettingsActionData {
  profile: ProfileSettingsSubmissionResult;
}

export async function loader({ context }: Route.LoaderArgs) {
  const session = requireCompletedProfileSessionFromContext(context);

  if (session instanceof Response) {
    return session;
  }

  return {
    settings: await loadProfileSettings({ session }),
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

  const result = await submitProfileSettings({
    formData: await request.formData(),
    session,
  });

  return data<ProfileSettingsActionData>(
    { profile: result },
    { status: getProfileSettingsResponseStatus(result) },
  );
}

export function meta() {
  return [{ title: "Profile settings | Asides" }];
}

export default function ProfileSettingsRoute({
  loaderData,
}: Route.ComponentProps) {
  const actionData = useActionData<typeof action>();
  const { isSuspended } = useOutletContext<SettingsRouteContext>();

  return (
    <ProfileSettingsForm
      disabled={isSuspended}
      key={getProfileSettingsFormKey(actionData?.profile, loaderData.settings)}
      result={actionData?.profile}
      settings={loaderData.settings}
    />
  );
}

function getProfileSettingsResponseStatus(
  result: ProfileSettingsSubmissionResult,
) {
  if (result.status === "updated") {
    return 200;
  }

  if (result.status === "suspended") {
    return 403;
  }

  if (result.status === "not_found") {
    return 404;
  }

  if (
    result.status === "username_taken" ||
    result.status === "cooldown" ||
    result.status === "stale"
  ) {
    return 409;
  }

  return 400;
}

function getProfileSettingsFormKey(
  result: ProfileSettingsSubmissionResult | undefined,
  settings: ProfileSettingsViewData,
) {
  if (result === undefined) {
    return "loaded";
  }

  const values = result.status === "updated" ? settings.values : result.values;

  return [
    "action",
    result.status,
    values.username,
    values.displayName,
    values.bio,
    values.avatarSource,
  ].join(":");
}

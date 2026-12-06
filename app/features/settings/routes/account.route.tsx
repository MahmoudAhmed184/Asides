import {
  data,
  useActionData,
  useOutletContext,
  type ShouldRevalidateFunctionArgs,
} from "react-router";

import type { Route } from "./+types/account.route";
import { requireCompletedProfileSessionAllowingInactiveFromContext } from "~/features/auth/services/auth.service.server";
import { AccountSettingsForm } from "~/features/settings/components/account-settings-form";
import {
  loadAccountSettings,
  submitAccountSettings,
  type AccountSettingsSubmissionResult,
} from "~/features/settings/services/account-settings.service.server";
import type { SettingsRouteContext } from "~/features/settings/types/settings.types";

interface AccountSettingsActionData {
  account: AccountSettingsSubmissionResult;
}

export async function loader({ context }: Route.LoaderArgs) {
  const session = requireCompletedProfileSessionAllowingInactiveFromContext(context);

  if (session instanceof Response) {
    return session;
  }

  return {
    settings: await loadAccountSettings({ session }),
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
  const session = requireCompletedProfileSessionAllowingInactiveFromContext(context);

  if (session instanceof Response) {
    return session;
  }

  const result = await submitAccountSettings({
    formData: await request.formData(),
    session,
  });

  return data<AccountSettingsActionData>(
    { account: result },
    { status: getAccountSettingsResponseStatus(result) },
  );
}

export function meta() {
  return [{ title: "Account settings | Asides" }];
}

export default function AccountSettingsRoute({
  loaderData,
}: Route.ComponentProps) {
  const actionData = useActionData<typeof action>();
  const { isSuspended } = useOutletContext<SettingsRouteContext>();

  return (
    <AccountSettingsForm
      isSuspended={isSuspended}
      key={getAccountSettingsFormKey(actionData?.account)}
      result={actionData?.account}
      settings={loaderData.settings}
    />
  );
}

function getAccountSettingsResponseStatus(
  result: AccountSettingsSubmissionResult,
) {
  if (
    result.status === "deactivated" ||
    result.status === "reactivated" ||
    result.status === "deletion_requested" ||
    result.status === "deletion_cancelled"
  ) {
    return 200;
  }

  if (result.status === "suspended") {
    return 403;
  }

  if (result.status === "not_found") {
    return 404;
  }

  if (
    result.status === "pending_deletion" ||
    result.status === "deletion_completed" ||
    result.status === "no_pending_deletion" ||
    result.status === "not_user_deactivated"
  ) {
    return 409;
  }

  return 400;
}

function getAccountSettingsFormKey(
  result: AccountSettingsSubmissionResult | undefined,
) {
  if (result === undefined) {
    return "loaded";
  }

  if (!("values" in result)) {
    return `action:${result.status}`;
  }

  return ["action", result.status, result.values.intent].join(":");
}

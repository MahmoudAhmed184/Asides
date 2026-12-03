import { Outlet, type ShouldRevalidateFunctionArgs } from "react-router";

import {
  isSessionSuspended,
  requireCompletedProfileSessionAllowingInactiveFromContext,
} from "~/features/auth/services/auth.service.server";
import { SettingsShell } from "~/features/settings/components/settings-shell";
import type { SettingsRouteContext } from "~/features/settings/types/settings.types";

import type { Route } from "./+types/settings-layout.route";

export function loader({ context }: Route.LoaderArgs) {
  const session = requireCompletedProfileSessionAllowingInactiveFromContext(context);

  if (session instanceof Response) {
    return session;
  }

  return {
    isSuspended: isSessionSuspended(session),
  } satisfies SettingsRouteContext;
}

export function shouldRevalidate({
  actionStatus,
  defaultShouldRevalidate,
  formAction,
  formMethod,
}: ShouldRevalidateFunctionArgs) {
  if (formMethod === undefined) {
    return false;
  }

  if (actionStatus !== undefined && actionStatus >= 400) {
    return false;
  }

  if (formMethod.toUpperCase() === "GET") {
    return defaultShouldRevalidate;
  }

  return isSettingsMutation(formAction);
}

export default function SettingsLayoutRoute({
  loaderData,
}: Route.ComponentProps) {
  return (
    <SettingsShell isSuspended={loaderData.isSuspended}>
      <Outlet context={loaderData satisfies SettingsRouteContext} />
    </SettingsShell>
  );
}

function isSettingsMutation(formAction: string | undefined) {
  if (formAction === undefined) {
    return false;
  }

  return getPathname(formAction).startsWith("/settings/");
}

function getPathname(value: string) {
  return value.startsWith("http")
    ? new URL(value).pathname
    : (value.split("?")[0] ?? "");
}

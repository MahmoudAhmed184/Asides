import {
  isRouteErrorResponse,
  Link,
  Outlet,
  type ShouldRevalidateFunctionArgs,
} from "react-router";

import { useAppShellData } from "~/components/layout/app-shell/app-shell-data-context";
import { AppShell } from "~/components/layout/app-shell/app-shell-frame";
import {
  isAccountSettingsPathname,
  requireCompletedProfileSessionAllowingInactiveFromContext,
  requireCompletedProfileSessionFromContext,
} from "~/features/auth/services/auth.service.server";
import { appShellRouteHandle } from "~/features/app-shell/app-shell-route";
import type { Route } from "./+types/app-layout.route";

export function loader({ context, url }: Route.LoaderArgs) {
  const session = isAccountSettingsPathname(url.pathname)
    ? requireCompletedProfileSessionAllowingInactiveFromContext(context)
    : requireCompletedProfileSessionFromContext(context);

  if (session instanceof Response) {
    return session;
  }

  return null;
}

export const handle = appShellRouteHandle;

export function shouldRevalidate({
  currentUrl,
  formAction,
  formMethod,
  nextUrl,
}: ShouldRevalidateFunctionArgs) {
  if (hasAuthenticationBoundaryChange(currentUrl, nextUrl)) {
    return true;
  }

  if (isMutation(formMethod)) {
    const actionPathname =
      formAction === undefined
        ? currentUrl.pathname
        : new URL(formAction, currentUrl).pathname;

    if (isAccountSettingsRoutePathname(actionPathname)) {
      return true;
    }
  }

  return false;
}

function isMutation(formMethod: string | undefined) {
  return formMethod !== undefined && formMethod.toUpperCase() !== "GET";
}

function isAccountSettingsRoutePathname(pathname: string) {
  return pathname === "/settings/account" || pathname === "/settings/account/";
}

function hasAuthenticationBoundaryChange(currentUrl: URL, nextUrl: URL) {
  return (
    currentUrl.pathname !== nextUrl.pathname &&
    (isAuthenticationPath(currentUrl.pathname) ||
      isAuthenticationPath(nextUrl.pathname))
  );
}

function isAuthenticationPath(pathname: string) {
  return (
    pathname === "/login" ||
    pathname === "/setup" ||
    pathname === "/api/auth" ||
    pathname.startsWith("/api/auth/")
  );
}

export default function AppLayoutRoute() {
  const shell = useRequiredAppShellData();

  return (
    <AppShell>
      <Outlet context={shell} />
    </AppShell>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  const shell = useAppShellData();
  const title = isRouteErrorResponse(error)
    ? `${String(error.status)} ${error.statusText}`
    : "Something went wrong";
  const message =
    isRouteErrorResponse(error) && typeof error.data === "string"
      ? error.data
      : "This page could not be loaded. Your navigation is still available.";
  const content = (
    <section
      aria-labelledby="app-route-error-title"
      className="mx-auto flex w-full max-w-2xl flex-col gap-4 rounded-2xl border bg-card p-6 text-card-foreground shadow-card"
    >
      <h1
        className="font-serif text-3xl font-semibold text-primary"
        id="app-route-error-title"
      >
        {title}
      </h1>
      <p className="text-sm leading-6 text-muted-foreground">{message}</p>
      <Link
        className="w-fit rounded-full border bg-background px-4 py-2 text-sm font-semibold text-foreground"
        to="/feed"
      >
        Return to feed
      </Link>
    </section>
  );

  return shell === undefined ? (
    <main className="mx-auto flex min-h-screen w-full items-center px-5 py-12">
      {content}
    </main>
  ) : (
    <AppShell>{content}</AppShell>
  );
}

function useRequiredAppShellData() {
  const shell = useAppShellData();

  if (shell === undefined) {
    throw new Error("Authenticated app routes require app shell data.");
  }

  return shell;
}

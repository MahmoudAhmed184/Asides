import type { ReactNode } from "react";
import { Link, useRouteLoaderData } from "react-router";

import { ThemeToggle } from "~/components/shared/theme-toggle/theme-toggle";
import { BrandLogo } from "~/components/shared/brand-logo/brand-logo";
import { Button } from "~/components/ui/button/button";
import type { loader as rootLoader, RootLoaderData } from "~/root";

interface PublicShellProps {
  children: ReactNode;
  headerVisibility?: "hidden" | "visible";
  showSessionEntry?: boolean;
}

export function PublicShell({
  children,
  headerVisibility = "visible",
  showSessionEntry = true,
}: PublicShellProps) {
  const rootData = useRouteLoaderData<typeof rootLoader>("root");
  const session = rootData?.session;

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      {headerVisibility === "visible" ? (
        <header className="sticky top-0 z-30 border-b bg-background">
          <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6 sm:py-3.5 lg:px-8">
            <Link className="flex min-w-0 items-center rounded-md outline-hidden focus-visible:ring-[3px] focus-visible:ring-ring/35" to="/">
              <BrandLogo />
            </Link>
            <nav
              aria-label="Public navigation"
              className="flex items-center gap-4 sm:gap-6"
            >
              <Link
                className="hidden min-h-6 items-center py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground sm:inline-flex"
                to="/terms"
              >
                Terms
              </Link>
              <Link
                className="hidden min-h-6 items-center py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground sm:inline-flex"
                to="/privacy"
              >
                Privacy
              </Link>
              <ThemeToggle />
              {showSessionEntry ? (
                <PublicSessionEntry session={session} />
              ) : (
                <span className="font-mono text-xs text-muted-foreground">
                  Invite-only beta
                </span>
              )}
            </nav>
          </div>
        </header>
      ) : null}
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-4 sm:px-6 sm:py-6 lg:px-8">
        {children}
      </main>
      <footer className="border-t bg-surface/60">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-2.5 px-4 py-5 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:py-6 lg:px-8">
          <p>Invite-only beta</p>
          <div className="flex items-center gap-5 sm:hidden">
            <Link
              className="inline-flex min-h-10 items-center py-2 hover:text-foreground"
              to="/terms"
            >
              Terms
            </Link>
            <Link
              className="inline-flex min-h-10 items-center py-2 hover:text-foreground"
              to="/privacy"
            >
              Privacy
            </Link>
          </div>
          <p className="sm:text-right">
            Anonymous to recipients and public viewers, not to the platform.
          </p>
        </div>
      </footer>
    </div>
  );
}

type PublicSession = RootLoaderData["session"];

function PublicSessionEntry({
  session,
}: {
  session: PublicSession | undefined;
}) {
  if (session?.status !== "authenticated") {
    return (
      <Button asChild className="px-4" size="sm">
        <Link to="/login">Log in</Link>
      </Button>
    );
  }

  if (session.profileStatus === "incomplete") {
    return (
      <Button asChild className="px-4" size="sm" variant="secondary">
        <Link to="/setup">
          Complete setup
          <ArrowRightIcon />
        </Link>
      </Button>
    );
  }

  return (
    <Button asChild className="gap-2 px-2 pr-3" size="sm" variant="secondary">
      <Link
        aria-label={`Open ${session.profile.displayName}'s profile`}
        to={`/${session.profile.username}`}
      >
        <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary font-serif text-xs font-semibold text-primary-foreground">
          {getInitial(session.profile.displayName)}
        </span>
        <span className="hidden max-w-28 truncate sm:inline">
          {session.profile.displayName}
        </span>
        <UserRoundIcon />
      </Link>
    </Button>
  );
}

function ArrowRightIcon() {
  return (
    <svg
      aria-hidden="true"
      data-icon="inline-end"
      fill="none"
      height="24"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.75"
      viewBox="0 0 24 24"
      width="24"
    >
      <path d="M5 12h14" />
      <path d="m12 5 7 7-7 7" />
    </svg>
  );
}

function UserRoundIcon() {
  return (
    <svg
      aria-hidden="true"
      data-icon="inline-end"
      fill="none"
      height="24"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.75"
      viewBox="0 0 24 24"
      width="24"
    >
      <circle cx="12" cy="8" r="5" />
      <path d="M20 21a8 8 0 0 0-16 0" />
    </svg>
  );
}

function getInitial(value: string) {
  return value.trim().slice(0, 1).toUpperCase() || "Q";
}

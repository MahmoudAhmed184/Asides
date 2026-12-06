import type { ReactNode } from "react";
import { Link } from "react-router";

import { BrandLogo } from "~/components/shared/brand-logo/brand-logo";
import { ThemeToggle } from "~/components/shared/theme-toggle/theme-toggle";

interface OnboardingShellProps {
  children: ReactNode;
}

export function OnboardingShell({ children }: OnboardingShellProps) {
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <header className="sticky top-0 z-20 border-b bg-background">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-4 px-4 py-3 sm:px-6 sm:py-3.5 lg:px-8">
          <Link className="flex min-w-0 items-center rounded-md outline-hidden focus-visible:ring-[3px] focus-visible:ring-ring/35" to="/">
            <BrandLogo />
          </Link>
          <ThemeToggle />
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-5 px-4 py-5 sm:gap-6 sm:px-6 sm:py-8 lg:px-8">
        {children}
      </main>
    </div>
  );
}

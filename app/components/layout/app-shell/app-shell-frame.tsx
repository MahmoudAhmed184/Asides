import type { ReactNode } from "react";
import { useLocation, useNavigation } from "react-router";

import { cn } from "~/lib/utils";

interface AppShellProps {
  children: ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  const location = useLocation();
  const navigation = useNavigation();
  const isRouteLoading =
    navigation.state === "loading" &&
    navigation.location.pathname !== location.pathname;

  return (
    <div className="min-h-screen bg-background text-foreground">
      <main
        aria-busy={isRouteLoading || undefined}
        className={cn(
          "mx-auto w-full max-w-7xl px-4 pb-[calc(8.5rem+env(safe-area-inset-bottom))] pt-8 transition-opacity duration-150 sm:px-6 sm:pt-10 lg:px-8",
          isRouteLoading && "opacity-70",
        )}
      >
        {children}
      </main>
    </div>
  );
}

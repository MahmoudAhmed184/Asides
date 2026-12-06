import type { ReactNode } from "react";
import { useLocation, useNavigation } from "react-router";

import { resolveAppNavigationState } from "~/components/layout/app-shell/app-shell-navigation";
import { AppNavigationBar } from "~/components/layout/app-shell/app-shell-navigation-host";
import { cn } from "~/lib/utils";
import type { AppShellData } from "~/types/app-shell-data";

interface AdminShellProps {
  shell: AppShellData;
  children: ReactNode;
}

export function AdminShell({ children, shell }: AdminShellProps) {
  const location = useLocation();
  const navigation = useNavigation();
  const { activeValue, isRouteLoading, items, pendingValue } =
    resolveAppNavigationState({
      hasUnreadNotifications: shell.unreadNotificationCount > 0,
      includeAdmin: true,
      locationPathname: location.pathname,
      navigationLocationPathname: navigation.location?.pathname,
      navigationState: navigation.state,
      profileHref: shell.profileHref,
    });

  return (
    <div className="min-h-screen bg-background text-foreground">
      <main
        aria-busy={isRouteLoading || undefined}
        className={cn(
          "mx-auto w-full max-w-6xl px-4 pb-[calc(7.25rem+env(safe-area-inset-bottom))] pt-5 transition-opacity duration-150 sm:px-6 sm:pt-8 lg:px-8",
          isRouteLoading && "opacity-70",
        )}
      >
        {children}
      </main>
      <AppNavigationBar
        activeValue={activeValue}
        className="md:max-w-[52rem]"
        items={items}
        pendingValue={pendingValue}
      />
    </div>
  );
}

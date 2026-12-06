import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { useFetcher, useLocation, useNavigation } from "react-router";

import {
  resolveAppNavigationState,
} from "~/components/layout/app-shell/app-shell-navigation";
import {
  AppShellDataContext,
  useAppShellData,
} from "~/components/layout/app-shell/app-shell-data-context";
import {
  FloatingPillNav,
  type FloatingPillNavItem,
} from "~/components/layout/floating-pill-nav/floating-pill-nav";
import type {
  AppShellData,
  UnreadNotificationCountData,
} from "~/types/app-shell-data";

const UNREAD_NOTIFICATION_COUNT_REFRESH_INTERVAL_MILLISECONDS = 60_000;
const UNREAD_NOTIFICATION_COUNT_ENDPOINT =
  "/api/notifications/unread-count";

export function AppShellDataProvider({
  children,
  shell,
}: {
  children: ReactNode;
  shell: AppShellData | undefined;
}) {
  const unreadCountFetcher = useFetcher<UnreadNotificationCountData>();
  useRefreshUnreadNotificationCount({
    enabled: shell !== undefined,
    load: unreadCountFetcher.load,
    state: unreadCountFetcher.state,
  });
  const refreshedShell = useMemo(
    () => mergeUnreadNotificationCount(shell, unreadCountFetcher.data),
    [shell, unreadCountFetcher.data],
  );

  return (
    <AppShellDataContext.Provider value={refreshedShell}>
      {children}
    </AppShellDataContext.Provider>
  );
}

function mergeUnreadNotificationCount(
  shell: AppShellData | undefined,
  refreshedCount: UnreadNotificationCountData | undefined,
) {
  if (shell === undefined || refreshedCount?.profileHref !== shell.profileHref) {
    return shell;
  }

  return {
    ...shell,
    unreadNotificationCount: refreshedCount.unreadNotificationCount,
  };
}

export function AppShellNavigationHost({
  onUnreadCountChange,
}: {
  onUnreadCountChange: (data: UnreadNotificationCountData) => void;
}) {
  const shell = useAppShellData();
  const unreadCountFetcher = useFetcher<UnreadNotificationCountData>();

  useRefreshUnreadNotificationCount({
    enabled: shell !== undefined,
    load: unreadCountFetcher.load,
    state: unreadCountFetcher.state,
  });

  useEffect(() => {
    if (unreadCountFetcher.data !== undefined) {
      onUnreadCountChange(unreadCountFetcher.data);
    }
  }, [onUnreadCountChange, unreadCountFetcher.data]);

  return <AppNavigation />;
}

export function AppNavigation() {
  const shell = useAppShellData();
  const location = useLocation();
  const navigation = useNavigation();

  if (shell === undefined) {
    return null;
  }

  const { activeValue, items, pendingValue } = resolveAppNavigationState({
    hasUnreadNotifications: shell.unreadNotificationCount > 0,
    locationPathname: location.pathname,
    navigationLocationPathname: navigation.location?.pathname,
    navigationState: navigation.state,
    profileHref: shell.profileHref,
  });

  return (
    <AppNavigationBar
      activeValue={activeValue}
      items={items}
      pendingValue={pendingValue}
    />
  );
}

export function AppNavigationBar({
  activeValue,
  className,
  items,
  pendingValue,
}: {
  activeValue: string;
  className?: string | undefined;
  items: readonly FloatingPillNavItem[];
  pendingValue?: string | undefined;
}) {
  return (
    <>
      <div
        aria-hidden="true"
        className="app-nav-scrim pointer-events-none fixed inset-x-0 bottom-0 z-30 h-[calc(5.5rem+env(safe-area-inset-bottom))] sm:hidden"
      />
      <FloatingPillNav
        activeValue={activeValue}
        ariaLabel="Primary app navigation"
        className={className}
        items={items}
        pendingValue={pendingValue}
      />
    </>
  );
}

function useRefreshUnreadNotificationCount({
  enabled,
  load,
  state,
}: {
  enabled: boolean;
  load: (href: string) => Promise<void>;
  state: "idle" | "loading" | "submitting";
}) {
  const loadRef = useRef(load);
  const stateRef = useRef(state);

  useEffect(() => {
    loadRef.current = load;
    stateRef.current = state;
  }, [load, state]);

  useEffect(() => {
    if (!enabled) {
      return;
    }

    const interval = window.setInterval(() => {
      if (
        document.visibilityState === "visible" &&
        stateRef.current === "idle"
      ) {
        void loadRef.current(UNREAD_NOTIFICATION_COUNT_ENDPOINT);
      }
    }, UNREAD_NOTIFICATION_COUNT_REFRESH_INTERVAL_MILLISECONDS);

    return () => {
      window.clearInterval(interval);
    };
  }, [enabled]);
}

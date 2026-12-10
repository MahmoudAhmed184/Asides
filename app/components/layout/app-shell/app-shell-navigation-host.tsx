import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  useFetcher,
  useLocation,
  useNavigate,
  useNavigation,
} from "react-router";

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
import {
  DEFAULT_POLL_INTERVAL_MILLISECONDS,
  FALLBACK_POLL_INTERVAL_MILLISECONDS,
  resolveRealtimeMode,
  showRealtimeNotificationToast,
  startNotificationRealtimeController,
  type NotificationRealtimeDependencies,
} from "~/features/notifications/realtime-client";
import type {
  AppShellData,
  UnreadNotificationCountData,
} from "~/types/app-shell-data";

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
    intervalMs: DEFAULT_POLL_INTERVAL_MILLISECONDS,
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
  realtimeDependencies,
  realtimeDevStreamEnabled = false,
  realtimeEnabled = false,
}: {
  onUnreadCountChange: (data: UnreadNotificationCountData) => void;
  realtimeDependencies?: NotificationRealtimeDependencies | undefined;
  realtimeDevStreamEnabled?: boolean | undefined;
  realtimeEnabled?: boolean | undefined;
}) {
  const shell = useAppShellData();
  const shellProfileHref = shell?.profileHref;
  const hasAuthenticatedShell = shellProfileHref !== undefined;
  const location = useLocation();
  const navigate = useNavigate();
  const unreadCountFetcher = useFetcher<UnreadNotificationCountData>();
  const mode = resolveRealtimeMode({
    realtimeDevStreamEnabled,
    realtimeEnabled,
  });
  const [fallbackState, setFallbackState] = useState<{
    mode: typeof mode;
    active: boolean;
  }>({ mode, active: false });
  const usingPollingFallback =
    fallbackState.mode === mode && fallbackState.active;
  const pollingEnabled =
    hasAuthenticatedShell && (mode === "polling" || usingPollingFallback);
  const pollIntervalMs = usingPollingFallback
    ? FALLBACK_POLL_INTERVAL_MILLISECONDS
    : DEFAULT_POLL_INTERVAL_MILLISECONDS;

  const loadUnreadCountRef = useRef(unreadCountFetcher.load);
  const unreadFetcherStateRef = useRef(unreadCountFetcher.state);
  const pendingUnreadReloadRef = useRef(false);
  const pathnameRef = useRef(location.pathname);
  const navigateRef = useRef(navigate);
  const realtimeDependenciesRef = useRef(realtimeDependencies);

  useEffect(() => {
    loadUnreadCountRef.current = unreadCountFetcher.load;
    unreadFetcherStateRef.current = unreadCountFetcher.state;
    pathnameRef.current = location.pathname;
    navigateRef.current = navigate;
    realtimeDependenciesRef.current = realtimeDependencies;
  }, [
    location.pathname,
    navigate,
    realtimeDependencies,
    unreadCountFetcher.load,
    unreadCountFetcher.state,
  ]);

  useEffect(() => {
    if (
      hasAuthenticatedShell &&
      unreadCountFetcher.state === "idle" &&
      pendingUnreadReloadRef.current
    ) {
      pendingUnreadReloadRef.current = false;
      void loadUnreadCountRef.current(UNREAD_NOTIFICATION_COUNT_ENDPOINT);
    }
  }, [hasAuthenticatedShell, unreadCountFetcher.state]);

  useRefreshUnreadNotificationCount({
    enabled: pollingEnabled,
    intervalMs: pollIntervalMs,
    load: unreadCountFetcher.load,
    state: unreadCountFetcher.state,
  });

  useEffect(() => {
    if (!hasAuthenticatedShell || mode === "polling") {
      return;
    }

    return startNotificationRealtimeController({
      dependencies: realtimeDependenciesRef.current,
      mode,
      onFallbackChange: (active) => {
        setFallbackState({ mode, active });
      },
      onSignal: (signal, { fromBroadcastChannel }) => {
        if (unreadFetcherStateRef.current === "idle") {
          void loadUnreadCountRef.current(UNREAD_NOTIFICATION_COUNT_ENDPOINT);
        } else {
          pendingUnreadReloadRef.current = true;
        }

        if (signal.kind === "created" && !fromBroadcastChannel) {
          showRealtimeNotificationToast({
            onNavigate: (href) => {
              void navigateRef.current(href);
            },
            pathname: pathnameRef.current,
            signal,
          });
        }
      },
    });
  }, [hasAuthenticatedShell, mode, shellProfileHref]);

  useEffect(() => {
    if (unreadCountFetcher.data !== undefined) {
      onUnreadCountChange(unreadCountFetcher.data);
    }
  }, [onUnreadCountChange, unreadCountFetcher.data]);

  const unreadCount = shell?.unreadNotificationCount;

  useEffect(() => {
    if (!hasAuthenticatedShell || unreadCount === undefined || typeof navigator === "undefined") {
      return;
    }

    const badgingNavigator = navigator as Navigator & {
      setAppBadge?: (contents?: number) => Promise<void>;
      clearAppBadge?: () => Promise<void>;
    };

    if (unreadCount > 0) {
      if (typeof badgingNavigator.setAppBadge === "function") {
        void badgingNavigator.setAppBadge(unreadCount).catch(() => undefined);
      }
    } else if (typeof badgingNavigator.clearAppBadge === "function") {
      void badgingNavigator.clearAppBadge().catch(() => undefined);
    }
  }, [hasAuthenticatedShell, unreadCount]);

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
  intervalMs,
  load,
  state,
}: {
  enabled: boolean;
  intervalMs: number;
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
    }, intervalMs);

    return () => {
      window.clearInterval(interval);
    };
  }, [enabled, intervalMs]);
}

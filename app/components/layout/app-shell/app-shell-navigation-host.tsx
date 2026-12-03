import type { LucideIcon, LucideProps } from "lucide-react";
import { forwardRef, useEffect, useMemo, useRef, type ReactNode } from "react";
import { useFetcher, useLocation, useNavigation } from "react-router";

import type {
  AppShellData,
  UnreadNotificationCountData,
} from "~/types/app-shell-data";
import {
  FloatingPillNav,
  type FloatingPillNavItem,
} from "~/components/layout/floating-pill-nav/floating-pill-nav";
import {
  AppShellDataContext,
  useAppShellData,
} from "~/components/layout/app-shell/app-shell-data-context";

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

  const isRouteLoading =
    navigation.state === "loading" &&
    navigation.location.pathname !== location.pathname;
  const appNavigation = getAppNavigation({
    hasUnreadNotifications: shell.unreadNotificationCount > 0,
    profileHref: shell.profileHref,
  });
  const activeValue = getActiveNavigationValue({
    pathname: location.pathname,
    profileHref: shell.profileHref,
  });
  const pendingValue = navigation.location
    ? getActiveNavigationValue({
        pathname: navigation.location.pathname,
        profileHref: shell.profileHref,
      })
    : undefined;
  const normalizedPendingValue =
    isRouteLoading && pendingValue !== activeValue ? pendingValue : undefined;

  return (
    <>
      <div
        aria-hidden="true"
        className="app-nav-scrim pointer-events-none fixed inset-x-0 bottom-0 z-30 h-[calc(5.5rem+env(safe-area-inset-bottom))] sm:hidden"
      />
      <FloatingPillNav
        activeValue={activeValue}
        ariaLabel="Primary app navigation"
        items={appNavigation}
        pendingValue={normalizedPendingValue}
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

interface AppNavigationInput {
  hasUnreadNotifications: boolean;
  profileHref: string;
}

function getAppNavigation({
  hasUnreadNotifications,
  profileHref,
}: AppNavigationInput): readonly FloatingPillNavItem[] {
  return [
    { value: "feed", to: "/feed", label: "Feed", icon: HouseIcon },
    { value: "inbox", to: "/inbox", label: "Inbox", icon: InboxIcon },
    {
      value: "notifications",
      to: "/notifications",
      label: "Notifications",
      icon: BellIcon,
      hasIndicator: hasUnreadNotifications,
    },
    { value: "profile", to: profileHref, label: "Profile", icon: UserRoundIcon },
    {
      value: "settings",
      to: "/settings/profile",
      label: "Settings",
      icon: SettingsIcon,
    },
  ] as const;
}

function getActiveNavigationValue({
  pathname,
  profileHref,
}: {
  pathname: string;
  profileHref: string;
}) {
  if (
    pathname === "/inbox" ||
    pathname === "/drafts" ||
    pathname === "/filtered" ||
    pathname.startsWith("/answer/")
  ) {
    return "inbox";
  }

  if (pathname === "/notifications") {
    return "notifications";
  }

  if (pathname.startsWith("/settings")) {
    return "settings";
  }

  if (profileHref !== "/settings/profile" && pathname === profileHref) {
    return "profile";
  }

  return "feed";
}

function createInlineNavIcon(
  renderContent: () => React.ReactNode,
  displayName: string,
): LucideIcon {
  const Icon = forwardRef<
    SVGSVGElement,
    Omit<LucideProps, "absoluteStrokeWidth">
  >(
    (
      {
        size = 24,
        strokeWidth = 2,
        color = "currentColor",
        ...props
      },
      ref,
    ) => (
      <svg
        fill="none"
        height={size}
        ref={ref}
        stroke={color}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={strokeWidth}
        viewBox="0 0 24 24"
        width={size}
        {...props}
      >
        {renderContent()}
      </svg>
    ),
  );
  Icon.displayName = displayName;
  return Icon as LucideIcon;
}

const HouseIcon = createInlineNavIcon(
  () => (
    <>
      <path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8" />
      <path d="M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
    </>
  ),
  "HouseIcon",
);

const InboxIcon = createInlineNavIcon(
  () => (
    <>
      <polyline points="22 12 16 12 14 15 10 15 8 12 2 12" />
      <path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11" />
    </>
  ),
  "InboxIcon",
);

const BellIcon = createInlineNavIcon(
  () => (
    <>
      <path d="M10.268 21a2 2 0 0 0 3.464 0" />
      <path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326" />
    </>
  ),
  "BellIcon",
);

const UserRoundIcon = createInlineNavIcon(
  () => (
    <>
      <circle cx="12" cy="8" r="5" />
      <path d="M20 21a8 8 0 0 0-16 0" />
    </>
  ),
  "UserRoundIcon",
);

const SettingsIcon = createInlineNavIcon(
  () => (
    <>
      <path d="M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  "SettingsIcon",
);

import {
  BellIcon,
  HouseIcon,
  InboxIcon,
  SettingsIcon,
  ShieldCheckIcon,
  UserRoundIcon,
} from "~/components/layout/app-shell/app-shell-nav-icons";
import type { FloatingPillNavItem } from "~/components/layout/floating-pill-nav/floating-pill-nav";

interface AppNavigationInput {
  hasUnreadNotifications: boolean;
  includeAdmin?: boolean | undefined;
  profileHref: string;
}

function getAppNavigation({
  hasUnreadNotifications,
  includeAdmin = false,
  profileHref,
}: AppNavigationInput): readonly FloatingPillNavItem[] {
  const items: FloatingPillNavItem[] = [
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
  ];

  if (includeAdmin) {
    items.push({
      value: "admin",
      to: "/admin",
      label: "Admin",
      icon: ShieldCheckIcon,
    });
  }

  return items;
}

function getActiveNavigationValue({
  pathname,
  profileHref,
}: {
  pathname: string;
  profileHref: string;
}) {
  if (pathname === "/admin" || pathname.startsWith("/admin/")) {
    return "admin";
  }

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

export function resolveAppNavigationState({
  hasUnreadNotifications,
  includeAdmin = false,
  locationPathname,
  navigationLocationPathname,
  navigationState,
  profileHref,
}: {
  hasUnreadNotifications: boolean;
  includeAdmin?: boolean | undefined;
  locationPathname: string;
  navigationLocationPathname: string | undefined;
  navigationState: "idle" | "loading" | "submitting";
  profileHref: string;
}) {
  const isRouteLoading =
    navigationState === "loading" &&
    navigationLocationPathname !== undefined &&
    navigationLocationPathname !== locationPathname;
  const items = getAppNavigation({
    hasUnreadNotifications,
    includeAdmin,
    profileHref,
  });
  const activeValue = getActiveNavigationValue({
    pathname: locationPathname,
    profileHref,
  });
  const rawPendingValue =
    navigationLocationPathname !== undefined
      ? getActiveNavigationValue({
          pathname: navigationLocationPathname,
          profileHref,
        })
      : undefined;

  return {
    activeValue,
    isRouteLoading,
    items,
    pendingValue:
      isRouteLoading && rawPendingValue !== activeValue
        ? rawPendingValue
        : undefined,
  };
}

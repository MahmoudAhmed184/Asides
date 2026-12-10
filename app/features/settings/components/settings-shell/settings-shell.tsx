import type { ReactNode } from "react";
import {
  Bell,
  LockKeyhole,
  MessageCircleQuestionMark,
  Settings2,
  ShieldCheck,
  SunMoon,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { NavLink, useLocation } from "react-router";

import { Badge } from "~/components/ui/badge/badge";
import { cn } from "~/lib/utils";

interface SettingsShellProps {
  isSuspended: boolean;
  children: ReactNode;
}

const settingsLinks = [
  {
    to: "/settings/profile",
    label: "Profile",
    icon: UserRound,
    description:
      "Manage your public identity, avatar source, and reserved username.",
  },
  {
    to: "/settings/privacy",
    label: "Privacy",
    icon: LockKeyhole,
    description:
      "Control question intake, follow-up permissions, and public count visibility.",
  },
  {
    to: "/settings/safety",
    label: "Safety",
    icon: ShieldCheck,
    description:
      "Pause intake, filter phrases, and review sender blocks created from private-question moderation.",
  },
  {
    to: "/settings/notifications",
    label: "Notifications",
    icon: Bell,
    description:
      "Choose which activity sends push notifications and manage connected devices.",
  },
  {
    to: "/settings/question-generation",
    label: "Questions",
    icon: MessageCircleQuestionMark,
    description: "Connect Gemini and choose what Asides should ask you about.",
  },
  {
    to: "/settings/appearance",
    label: "Appearance",
    icon: SunMoon,
    description: "Choose a light, dark, or system theme for this device.",
  },
  {
    to: "/settings/account",
    label: "Account",
    icon: Settings2,
    description: "Manage profile availability and account deletion requests.",
  },
] as const;

export function SettingsShell({ isSuspended, children }: SettingsShellProps) {
  const location = useLocation();
  const panel = getPanelMetadata(location.pathname);

  return (
    <div className="mx-auto w-full max-w-[860px]">
      <header className="mb-4 flex flex-wrap items-center gap-3 sm:mb-6">
        <h1 className="font-serif text-3xl font-semibold leading-tight tracking-[-0.02em] text-foreground">
          Settings
        </h1>
        {isSuspended ? <Badge variant="outline">Locked</Badge> : null}
      </header>

      <div className="grid grid-cols-1 gap-4 sm:gap-6 md:grid-cols-[200px_minmax(0,1fr)] md:items-start">
        <SettingsNavigation />

        <section className="min-w-0 overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-card">
          <div className="border-b bg-surface p-4 sm:px-6 sm:py-5">
            <h2 className="font-serif text-xl font-semibold leading-tight text-foreground">
              {panel.label}
            </h2>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-muted-foreground">
              {panel.description}
            </p>
          </div>
          {children}
        </section>
      </div>
    </div>
  );
}

function SettingsNavigation() {
  // Show settings tabs in a compact segmented grid on narrow viewports so
  // labels never slice mid-word at a horizontal scroll edge, then stack as a
  // sticky rail from md upward.
  return (
    <nav
      aria-label="Settings navigation"
      className="min-w-0 md:sticky md:top-6"
    >
      <div className="grid grid-cols-2 gap-1 rounded-2xl border bg-card p-1.5 shadow-card sm:grid-cols-3 md:flex md:flex-col md:gap-0.5 md:p-2">
        {settingsLinks.map((link) => (
          <SettingsNavigationLink
            icon={link.icon}
            key={link.to}
            label={link.label}
            to={link.to}
          />
        ))}
      </div>
    </nav>
  );
}

function SettingsNavigationLink({
  icon: Icon,
  label,
  to,
}: {
  icon: LucideIcon;
  label: string;
  to: string;
}) {
  return (
    <NavLink
      className={({ isActive, isPending }) =>
        cn(
          "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-xs font-semibold text-muted-foreground transition-colors md:min-h-9 md:w-full md:justify-start md:gap-2 md:px-3 md:text-sm",
          isActive || isPending
            ? "bg-secondary text-primary"
            : "hover:bg-surface hover:text-foreground",
        )
      }
      prefetch="intent"
      to={to}
    >
      <Icon aria-hidden="true" className="hidden size-4 shrink-0 md:block" />
      <span className="truncate">{label}</span>
    </NavLink>
  );
}

function getPanelMetadata(pathname: string) {
  return settingsLinks.find((link) => pathname === link.to) ?? settingsLinks[0];
}

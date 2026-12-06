import type { ReactNode } from "react";
import {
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
      <header className="mb-6 flex flex-wrap items-center gap-3">
        <h1 className="font-serif text-3xl font-semibold leading-tight tracking-[-0.02em] text-foreground">
          Settings
        </h1>
        {isSuspended ? <Badge variant="outline">Locked</Badge> : null}
      </header>

      <div className="grid gap-6 md:grid-cols-[200px_minmax(0,1fr)] md:items-start">
        <SettingsNavigation />

        <section className="min-w-0 overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-card">
          <div className="border-b bg-surface p-5 sm:px-6">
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
  // min-w-0 lets this grid item shrink below the pill row's min-content width.
  // Without it the row of non-shrinking tabs sets the column width and the
  // whole page scrolls sideways on narrow screens.
  return (
    <nav
      aria-label="Settings navigation"
      className="min-w-0 md:sticky md:top-6"
    >
      <div className="no-scrollbar flex gap-1 overflow-x-auto rounded-full border bg-card p-1.5 shadow-card md:flex-col md:gap-0.5 md:rounded-2xl md:p-2">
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
          // Content-sized on mobile so the row scrolls with readable labels
          // instead of squeezing every tab into an ellipsis.
          "inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-full px-4 text-sm font-semibold text-muted-foreground transition-colors md:h-auto md:min-h-9 md:w-full md:justify-start md:rounded-xl md:px-3 md:py-2 md:text-sm",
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

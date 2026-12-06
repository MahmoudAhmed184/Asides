import { FileText, Funnel, Inbox } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router";

import { Badge } from "~/components/ui/badge/badge";
import { cn } from "~/lib/utils";

export type InboxWorkflowFolder = "inbox" | "drafts" | "filtered";

interface InboxWorkflowNavProps {
  active: InboxWorkflowFolder;
  counts?: Partial<Record<InboxWorkflowFolder, number>> | undefined;
}

interface InboxWorkflowShellProps extends InboxWorkflowNavProps {
  actions?: ReactNode;
  children: ReactNode;
  description: string;
  locked?: boolean | undefined;
}

const inboxWorkflowLinks = [
  {
    id: "inbox",
    label: "All Questions",
    to: "/inbox",
    icon: Inbox,
  },
  {
    id: "drafts",
    label: "Drafts",
    to: "/drafts",
    icon: FileText,
  },
  {
    id: "filtered",
    label: "Filtered",
    to: "/filtered",
    icon: Funnel,
  },
] as const satisfies readonly {
  id: InboxWorkflowFolder;
  label: string;
  to: string;
  icon: LucideIcon;
}[];

export function InboxWorkflowShell({
  actions,
  active,
  children,
  counts,
  description,
  locked = false,
}: InboxWorkflowShellProps) {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5 sm:gap-6">
      <header className="flex flex-col gap-3.5 border-b pb-0 sm:gap-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-serif text-3xl font-semibold leading-tight tracking-[-0.02em] text-foreground">
                Inbox
              </h1>
              {locked ? <Badge variant="outline">Locked</Badge> : null}
            </div>
            <p className="mt-1.5 text-sm leading-6 text-muted-foreground">
              {description}
            </p>
          </div>
          {actions === undefined ? null : (
            <div className="flex shrink-0 items-center gap-2">{actions}</div>
          )}
        </div>
        <InboxWorkflowNav active={active} counts={counts} />
      </header>

      <div className="flex flex-col gap-4">{children}</div>
    </div>
  );
}

export function InboxWorkflowNav({ active, counts }: InboxWorkflowNavProps) {
  return (
    <nav
      aria-label="Inbox workflow"
      className="no-scrollbar -mb-px flex max-w-full gap-1 overflow-x-auto"
    >
      {inboxWorkflowLinks.map((link) => {
        const isActive = link.id === active;
        const Icon = link.icon;
        const count = counts?.[link.id];

        return (
          <Link
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "group relative inline-flex min-h-11 shrink-0 items-center gap-2 px-3 py-2 text-xs font-semibold transition-colors after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:rounded-full after:transition-colors sm:min-h-10 sm:px-4",
              isActive
                ? "text-primary after:bg-primary"
                : "text-muted-foreground after:bg-transparent hover:text-foreground",
            )}
            key={link.id}
            to={link.to}
          >
            <Icon
              aria-hidden="true"
              className="hidden sm:block"
              data-icon="inline-start"
            />
            <span>{link.label}</span>
            {count === undefined ? null : (
              <span
                className={cn(
                  "font-mono text-xs tabular-nums",
                  isActive ? "text-primary" : "text-muted-foreground",
                )}
              >
                {count}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}

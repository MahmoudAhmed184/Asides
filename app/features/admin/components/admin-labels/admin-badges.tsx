import type {
  AdminReportReason,
  AdminReportStatus,
} from "~/features/admin/types/admin.types";
import {
  reportReasonLabels,
  reportReasonSeverity,
  reportStatusLabels,
} from "~/features/admin/components/admin-labels/admin-labels";
import { cn } from "~/lib/utils";

const reasonBadgeStyles = {
  urgent:
    "border-destructive/35 bg-[color-mix(in_oklab,var(--destructive)_8%,var(--card))] text-foreground",
  elevated:
    "border-warning/35 bg-[color-mix(in_oklab,var(--warning)_10%,var(--card))] text-foreground",
  standard: "border-border bg-surface text-secondary-foreground",
} as const;

const reasonDotStyles = {
  urgent: "bg-destructive",
  elevated: "bg-warning",
  standard: "bg-muted-foreground",
} as const;

const statusBadgeStyles: Record<AdminReportStatus, string> = {
  open: "border-primary/30 bg-primary/10 text-primary",
  reviewed: "border-border bg-surface text-foreground",
  actioned: "border-success/35 bg-success/10 text-foreground",
  dismissed: "border-border bg-surface text-muted-foreground",
};

/** Renders a severity-coded report reason chip without relying on color alone. */
export function ReportReasonBadge({
  reason,
}: {
  reason: AdminReportReason;
}) {
  const severity = reportReasonSeverity[reason];

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium",
        reasonBadgeStyles[severity],
      )}
    >
      <span
        aria-hidden="true"
        className={cn("size-1.5 shrink-0 rounded-full", reasonDotStyles[severity])}
      />
      <span>{reportReasonLabels[reason]}</span>
    </span>
  );
}

/** Renders a semantic status chip aligned with the editorial palette tokens. */
export function ReportStatusBadge({
  status,
}: {
  status: AdminReportStatus;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-md border px-2 py-0.5 font-mono text-xs font-medium",
        statusBadgeStyles[status],
      )}
    >
      {reportStatusLabels[status]}
    </span>
  );
}

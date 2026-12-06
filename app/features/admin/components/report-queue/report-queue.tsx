import { ArrowRight, Inbox, TriangleAlert } from "lucide-react";
import { Link } from "react-router";

import { Button } from "~/components/ui/button/button";
import {
  ReportReasonBadge,
  ReportStatusBadge,
  reportStatusLabels,
  targetTypeLabels,
} from "~/features/admin/components/admin-labels";
import type { AdminReportQueueViewData } from "~/features/admin/types/admin.types";
import { adminQueueStatusValues } from "~/features/admin/validations/admin-validation-constants";
import { formatMediumDateTime } from "~/lib/date-format";
import { cn } from "~/lib/utils";

interface ReportQueueProps {
  queue: AdminReportQueueViewData;
}

/**
 * Moderation triage workspace header, workflow status tabs, and divided report
 * ledger.
 */
export function ReportQueue({ queue }: ReportQueueProps) {
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6">
      <header className="flex flex-col gap-4 border-b pb-0">
        <div className="min-w-0">
          <h1 className="font-serif text-3xl font-semibold leading-tight tracking-[-0.02em] text-foreground">
            Moderation queue
          </h1>
          <p className="mt-1.5 max-w-prose text-sm leading-6 text-muted-foreground">
            Review incoming safety reports, inspect reported targets, and record
            audited decisions.
          </p>
        </div>
        <ReportStatusFilters queue={queue} />
      </header>

      <section
        aria-labelledby="admin-queue-heading"
        className="overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-card"
      >
        <h2 className="sr-only" id="admin-queue-heading">
          {reportStatusLabels[queue.status]} reports
        </h2>

        {queue.reports.length === 0 ? (
          <EmptyQueueState queue={queue} />
        ) : (
          <>
            <div className="divide-y divide-border">
              {queue.reports.map((report) => (
                <ReportQueueRow
                  currentStatus={queue.status}
                  key={report.id}
                  report={report}
                />
              ))}
            </div>
            {queue.nextCursor === undefined ? null : (
              <div className="border-t bg-surface/40 px-5 py-3.5 sm:px-6">
                <Button
                  asChild
                  className="min-h-11 sm:min-h-9"
                  size="sm"
                  variant="outline"
                >
                  <Link to={createNextQueueHref(queue)}>Older reports</Link>
                </Button>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}

function createNextQueueHref(queue: AdminReportQueueViewData) {
  const searchParams = new URLSearchParams();

  if (queue.status !== "open") {
    searchParams.set("status", queue.status);
  }

  if (queue.nextCursor !== undefined) {
    searchParams.set("cursor", queue.nextCursor);
  }

  return `/admin?${searchParams.toString()}`;
}

function ReportStatusFilters({ queue }: ReportQueueProps) {
  return (
    <nav
      aria-label="Report status filters"
      className="no-scrollbar -mb-px flex max-w-full gap-0.5 overflow-x-auto sm:gap-1"
    >
      {adminQueueStatusValues.map((status) => {
        const isActive = queue.status === status;

        return (
          <Link
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "relative inline-flex min-h-11 flex-auto shrink-0 items-center justify-center gap-0.5 whitespace-nowrap rounded-t-md px-0.5 py-2 text-xs font-semibold transition-colors outline-hidden after:absolute after:inset-x-1 after:bottom-0 after:h-0.5 after:rounded-full after:transition-colors focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring min-[360px]:gap-1 min-[360px]:px-1 sm:min-h-10 sm:flex-initial sm:justify-start sm:gap-2 sm:px-4 sm:after:inset-x-2",
              isActive
                ? "text-primary after:bg-primary"
                : "text-muted-foreground after:bg-transparent hover:text-foreground",
            )}
            key={status}
            to={status === "open" ? "/admin" : `/admin?status=${status}`}
          >
            <span>{reportStatusLabels[status]}</span>{" "}
            <span
              className={cn(
                "font-mono text-xs tabular-nums",
                isActive ? "text-primary" : "text-muted-foreground",
              )}
            >
              {queue.counts[status]}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}

function EmptyQueueState({ queue }: ReportQueueProps) {
  const showOpenReturn = queue.status !== "open" && queue.counts.open > 0;

  return (
    <div className="flex flex-col items-start gap-4 px-5 py-8 sm:flex-row sm:items-center sm:justify-between sm:px-6">
      <div className="flex items-start gap-3.5">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full border bg-surface text-muted-foreground">
          <Inbox aria-hidden="true" className="size-4" />
        </span>
        <div>
          <h3 className="text-base font-semibold text-foreground">
            No {reportStatusLabels[queue.status].toLowerCase()} reports
          </h3>
          <p className="mt-1 max-w-prose text-sm leading-6 text-muted-foreground">
            {queue.status === "open"
              ? "New safety reports will appear here as soon as they need review."
              : `There are currently no ${reportStatusLabels[queue.status].toLowerCase()} reports.`}
          </p>
        </div>
      </div>

      {showOpenReturn ? (
        <Button
          asChild
          className="min-h-11 shrink-0 sm:min-h-9"
          size="sm"
          variant="outline"
        >
          <Link to="/admin">
            Review {queue.counts.open} open
            <ArrowRight aria-hidden="true" data-icon="inline-end" />
          </Link>
        </Button>
      ) : null}
    </div>
  );
}

function ReportQueueRow({
  currentStatus,
  report,
}: {
  currentStatus: AdminReportQueueViewData["status"];
  report: AdminReportQueueViewData["reports"][number];
}) {
  return (
    <article className="flex flex-col gap-4 px-5 py-4 transition-colors hover:bg-surface/65 sm:flex-row sm:items-start sm:justify-between sm:gap-6 sm:px-6">
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
          <ReportReasonBadge reason={report.reason} />
          {currentStatus === report.status ? null : (
            <ReportStatusBadge status={report.status} />
          )}
          {report.targetStatus === "missing" ? (
            <span className="inline-flex items-center gap-1.5 rounded-md border border-destructive/35 bg-[color-mix(in_oklab,var(--destructive)_8%,var(--card))] px-2 py-0.5 font-mono text-xs font-medium text-foreground">
              <TriangleAlert
                aria-hidden="true"
                className="size-3.5 text-destructive"
              />
              Target missing
            </span>
          ) : null}
          <ul className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-xs leading-5 text-muted-foreground">
            <li>{targetTypeLabels[report.targetType]}</li>
            <li>
              <time dateTime={report.createdAt}>
                {formatMediumDateTime(report.createdAt)}
              </time>
            </li>
            {report.metadata.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>

        <h3 className="break-words text-base font-semibold leading-snug text-foreground">
          {report.targetLabel}
        </h3>

        <p className="line-clamp-2 break-words rounded-lg bg-surface/65 px-3 py-2 text-sm leading-6 text-foreground/90">
          {report.contentPreview}
        </p>

        {report.detailsPreview !== null ? (
          <p className="line-clamp-2 break-words text-xs leading-5 text-muted-foreground">
            <span className="font-medium text-foreground/80">
              Reporter note:
            </span>{" "}
            {report.detailsPreview}
          </p>
        ) : null}
      </div>

      <div className="flex shrink-0 items-center sm:pt-0.5">
        <Button
          asChild
          className="min-h-11 w-full sm:min-h-9 sm:w-fit"
          size="sm"
          variant="outline"
        >
          <Link to={`/admin/reports/${report.id}`}>
            Review
            <ArrowRight aria-hidden="true" data-icon="inline-end" />
          </Link>
        </Button>
      </div>
    </article>
  );
}

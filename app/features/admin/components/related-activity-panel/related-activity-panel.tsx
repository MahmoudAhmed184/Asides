import { Link } from "react-router";

import {
  adminActionLabels,
  ReportReasonBadge,
  ReportStatusBadge,
} from "~/features/admin/components/admin-labels";
import type { AdminReportDetailViewData } from "~/features/admin/types/admin.types";
import { formatMediumDateTime } from "~/lib/date-format";

interface RelatedActivityPanelProps {
  currentReportId?: string | undefined;
  related: AdminReportDetailViewData["related"];
}

/**
 * Cohesive dossier panel uniting same-target report history, moderation audit
 * trail, and non-raw safety counts.
 */
export function RelatedActivityPanel({
  currentReportId,
  related,
}: RelatedActivityPanelProps) {
  return (
    <section
      aria-labelledby="case-history-heading"
      className="overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-card"
    >
      <header className="border-b bg-surface/60 px-4 py-3.5 sm:px-6 sm:py-4">
        <h2
          className="font-serif text-lg font-semibold leading-tight text-foreground"
          id="case-history-heading"
        >
          Case history &amp; safety signals
        </h2>
      </header>

      <div className="grid grid-cols-1 divide-y divide-border md:grid-cols-2 md:divide-x md:divide-y-0">
        <div className="flex flex-col gap-3 p-4 sm:p-6">
          <div>
            <h3 className="text-sm font-semibold text-foreground">
              Same-target reports
            </h3>
            <p className="mt-0.5 text-xs leading-5 text-muted-foreground">
              Recent reports referencing this target
            </p>
          </div>

          {related.sameTargetReports.length === 0 ? (
            <EmptyLine>No related reports recorded.</EmptyLine>
          ) : (
            <ul className="flex flex-col gap-2.5">
              {related.sameTargetReports.map((report) => {
                const isCurrent = report.id === currentReportId;

                return (
                  <li
                    className="flex flex-col gap-1.5 rounded-xl border bg-surface/75 px-3.5 py-3"
                    key={report.id}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <ReportReasonBadge reason={report.reason} />
                        <ReportStatusBadge status={report.status} />
                      </div>
                      {isCurrent ? (
                        <span className="font-mono text-xs font-medium text-primary">
                          Current
                        </span>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {isCurrent ? (
                        <span className="break-all font-mono text-xs font-medium text-foreground">
                          {report.id}
                        </span>
                      ) : (
                        <Link
                          className="inline-flex min-h-11 items-center break-all font-mono text-xs font-medium text-primary underline-offset-4 hover:underline sm:min-h-0"
                          to={`/admin/reports/${report.id}`}
                        >
                          {report.id}
                        </Link>
                      )}
                      <time
                        className="font-mono text-xs text-muted-foreground"
                        dateTime={report.createdAt}
                      >
                        {formatMediumDateTime(report.createdAt)}
                      </time>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="flex flex-col gap-3 p-4 sm:p-6">
          <div>
            <h3 className="text-sm font-semibold text-foreground">
              Previous actions
            </h3>
            <p className="mt-0.5 text-xs leading-5 text-muted-foreground">
              Audit trail recorded for this target
            </p>
          </div>

          {related.previousAdminActions.length === 0 ? (
            <EmptyLine>No previous moderation actions logged.</EmptyLine>
          ) : (
            <ul className="flex flex-col gap-2.5">
              {related.previousAdminActions.map((action) => (
                <li
                  className="flex flex-col gap-1.5 rounded-xl border bg-surface/75 px-3.5 py-3"
                  key={action.id}
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-xs font-semibold text-foreground">
                      {adminActionLabels[action.actionType]}
                    </span>
                    <time
                      className="font-mono text-xs text-muted-foreground"
                      dateTime={action.createdAt}
                    >
                      {formatMediumDateTime(action.createdAt)}
                    </time>
                  </div>
                  {action.notes !== null ? (
                    <p className="whitespace-pre-wrap break-words text-sm leading-6 text-muted-foreground">
                      {action.notes}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="border-t bg-surface/40 px-4 py-4 sm:px-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-sm font-semibold text-foreground">
            Repeated message activity
          </h3>
          <span className="text-xs leading-5 text-muted-foreground">
            Recent questions matching these characteristics
          </span>
        </div>

        {related.questionSafetyCounts === null ? (
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Repeated message counts only apply to reported questions.
          </p>
        ) : (
          <dl className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <CountCard
              label="Same device or browser"
              value={
                related.questionSafetyCounts.sameSafetyFingerprintQuestionCount
              }
            />
            <CountCard
              label="Same network address"
              value={related.questionSafetyCounts.sameIpQuestionCount}
            />
            <CountCard
              label="Identical message wording"
              value={
                related.questionSafetyCounts.sameNormalizedTextQuestionCount
              }
            />
          </dl>
        )}
      </div>
    </section>
  );
}

function CountCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border bg-card px-3.5 py-2.5 sm:flex-col sm:items-start sm:gap-1">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="font-mono text-base font-semibold tabular-nums text-foreground">
        {value}
      </dd>
    </div>
  );
}

function EmptyLine({ children }: { children: string }) {
  return <p className="text-sm leading-6 text-muted-foreground">{children}</p>;
}

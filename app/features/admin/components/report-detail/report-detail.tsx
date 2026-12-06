import { ExternalLink, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router";

import { Button } from "~/components/ui/button/button";
import {
  formatTargetStatus,
  questionIdentityLabels,
  reportReasonLabels,
} from "~/features/admin/components/admin-labels";
import type { AdminReportDetailViewData } from "~/features/admin/types/admin.types";
import { formatMediumDateTime } from "~/lib/date-format";

interface ReportDetailProps {
  detail: AdminReportDetailViewData;
}

/**
 * Primary case-file panels for a report: reported target specimen and
 * reporter submission metadata.
 */
export function ReportDetail({ detail }: ReportDetailProps) {
  return (
    <div className="flex flex-col gap-6">
      <TargetCard detail={detail} />
      <ReportSubmissionCard detail={detail} />
    </div>
  );
}

function TargetCard({ detail }: ReportDetailProps) {
  const target = detail.target;

  if (target.type === "missing") {
    return (
      <TargetCardShell
        subtitle="The reported target no longer exists."
        title={target.label}
      >
        <div className="flex items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm leading-6 text-foreground">
          <TriangleAlert
            aria-hidden="true"
            className="mt-0.5 size-4 shrink-0 text-destructive"
          />
          <p>
            This content or account has already been permanently deleted or is
            no longer stored.
          </p>
        </div>
      </TargetCardShell>
    );
  }

  if (target.type === "question") {
    return (
      <TargetCardShell
        footer={
          <MetadataStrip>
            <MetadataItem
              label="Status"
              value={formatTargetStatus(target.status)}
            />
            <MetadataItem
              label="Identity"
              value={questionIdentityLabels[target.identity]}
            />
            <MetadataItem
              label="Created"
              value={formatMediumDateTime(target.createdAt)}
            />
            <MetadataItem
              label="Deleted"
              value={
                target.deletedAt === null
                  ? "No"
                  : formatMediumDateTime(target.deletedAt)
              }
            />
          </MetadataStrip>
        }
        subtitle={
          <>
            {target.senderLabel} to{" "}
            <span className="break-all font-mono text-xs text-foreground">
              @{target.recipientProfile.username}
            </span>
          </>
        }
        title="Reported question"
      >
        <blockquote className="whitespace-pre-wrap break-words rounded-xl border bg-surface/75 px-4 py-4 font-serif text-lg font-semibold italic leading-7 text-foreground sm:px-5">
          {target.text}
        </blockquote>
      </TargetCardShell>
    );
  }

  if (target.type === "thread_item") {
    return (
      <TargetCardShell
        action={
          target.publicHref !== null ? (
            <OpenPublicTargetLink to={target.publicHref} />
          ) : undefined
        }
        footer={
          <MetadataStrip>
            <MetadataItem
              label="Status"
              value={formatTargetStatus(target.status)}
            />
            <MetadataItem
              label="Published"
              value={
                target.publishedAt === null
                  ? "Not published"
                  : formatMediumDateTime(target.publishedAt)
              }
            />
            <MetadataItem
              label="Deleted"
              value={
                target.deletedAt === null
                  ? "No"
                  : `${formatMediumDateTime(target.deletedAt)} by ${
                      target.deletedBy === "admin"
                        ? "moderator"
                        : (target.deletedBy ?? "unknown")
                    }`
              }
            />
          </MetadataStrip>
        }
        subtitle={
          <>
            By{" "}
            <span className="break-all font-mono text-xs text-foreground">
              @{target.ownerProfile.username}
            </span>
          </>
        }
        title="Reported public answer"
      >
        <div className="flex flex-col gap-3.5 rounded-xl border bg-surface/75 p-3.5 sm:gap-4 sm:p-5">
          {target.questionText !== null ? (
            <div>
              <p className="mb-1.5 font-mono text-xs font-medium text-muted-foreground">
                Question
              </p>
              <p className="whitespace-pre-wrap break-words font-serif text-lg font-semibold italic leading-7 text-foreground">
                {target.questionText}
              </p>
            </div>
          ) : null}

          <div
            className={
              target.questionText !== null
                ? "border-t border-dashed pt-4"
                : undefined
            }
          >
            <p className="mb-1.5 font-mono text-xs font-medium text-muted-foreground">
              Answer
            </p>
            <p className="whitespace-pre-wrap break-words text-sm leading-7 text-foreground/95">
              {target.answerText}
            </p>
          </div>
        </div>
      </TargetCardShell>
    );
  }

  return (
    <TargetCardShell
      action={
        target.publicHref !== null ? (
          <OpenPublicTargetLink to={target.publicHref} />
        ) : undefined
      }
      footer={
        <MetadataStrip>
          <MetadataItem
            label="Status"
            value={formatTargetStatus(target.status)}
          />
          <MetadataItem
            label="Created"
            value={formatMediumDateTime(target.createdAt)}
          />
        </MetadataStrip>
      }
      subtitle={
        <>
          <span className="break-words">{target.displayName}</span>{" "}
          <span className="break-all font-mono text-xs text-foreground">
            @{target.username}
          </span>
        </>
      }
      title="Reported profile"
    >
      <div className="rounded-xl border bg-surface/75 p-4 sm:p-5">
        <p className="mb-1.5 font-mono text-xs font-medium text-muted-foreground">
          Bio
        </p>
        <p className="whitespace-pre-wrap break-words text-sm leading-6 text-foreground">
          {target.bio ?? "No public bio set."}
        </p>
      </div>
    </TargetCardShell>
  );
}

function TargetCardShell({
  action,
  children,
  footer,
  subtitle,
  title,
}: {
  action?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  subtitle: ReactNode;
  title: string;
}) {
  return (
    <section
      aria-labelledby="reported-target-heading"
      className="overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-card"
    >
      <header className="flex flex-wrap items-start justify-between gap-3 border-b bg-surface/60 px-4 py-3.5 sm:px-6 sm:py-4">
        <div className="min-w-0">
          <h2
            className="font-serif text-xl font-semibold leading-tight text-foreground"
            id="reported-target-heading"
          >
            {title}
          </h2>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">
            {subtitle}
          </p>
        </div>
        {action}
      </header>

      <div className="p-4 sm:p-6">{children}</div>

      {footer}
    </section>
  );
}

function OpenPublicTargetLink({ to }: { to: string }) {
  return (
    <Button
      asChild
      className="min-h-11 shrink-0 sm:min-h-9"
      size="sm"
      variant="outline"
    >
      <Link to={to}>
        Open public page
        <ExternalLink aria-hidden="true" data-icon="inline-end" />
      </Link>
    </Button>
  );
}

function ReportSubmissionCard({ detail }: ReportDetailProps) {
  return (
    <section
      aria-labelledby="reporter-submission-heading"
      className="overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-card"
    >
      <header className="border-b bg-surface/60 px-4 py-3.5 sm:px-6 sm:py-4">
        <h2
          className="font-serif text-lg font-semibold leading-tight text-foreground"
          id="reporter-submission-heading"
        >
          Reporter submission
        </h2>
      </header>

      <div className="flex flex-col gap-4 p-4 sm:p-6">
        {detail.report.details !== null ? (
          <p className="whitespace-pre-wrap break-words rounded-xl border bg-surface/75 px-4 py-3 text-sm leading-6 text-foreground">
            {detail.report.details}
          </p>
        ) : (
          <p className="text-sm leading-6 text-muted-foreground">
            No additional details supplied by the reporter.
          </p>
        )}

        <dl className="grid grid-cols-2 gap-x-6 gap-y-3 border-t border-dashed pt-4 sm:grid-cols-3">
          <MetadataItem
            label="Reason"
            value={reportReasonLabels[detail.report.reason]}
          />
          <MetadataItem
            label="Submitted"
            value={formatMediumDateTime(detail.report.createdAt)}
          />
          <MetadataItem
            label="Reviewed"
            value={
              detail.report.reviewedAt === null
                ? "Not reviewed"
                : formatMediumDateTime(detail.report.reviewedAt)
            }
          />
        </dl>
      </div>
    </section>
  );
}

function MetadataStrip({ children }: { children: ReactNode }) {
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-t bg-surface/40 px-4 py-3.5 sm:grid-cols-3 sm:gap-x-6 sm:px-6">
      {children}
    </dl>
  );
}

function MetadataItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 break-words font-mono text-xs leading-5 text-foreground">
        {value}
      </dd>
    </div>
  );
}

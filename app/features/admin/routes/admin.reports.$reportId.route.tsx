import { ArrowLeft } from "lucide-react";
import { Link, useActionData } from "react-router";

import type { Route } from "./+types/admin.reports.$reportId.route";
import { UnavailableState } from "~/components/shared/unavailable-state/unavailable-state";
import { Button } from "~/components/ui/button/button";
import { AdminActionForm } from "~/features/admin/components/admin-action-form";
import {
  ReportReasonBadge,
  ReportStatusBadge,
  targetTypeLabels,
} from "~/features/admin/components/admin-labels";
import { AdminShell } from "~/features/admin/components/admin-shell/admin-shell";
import { RelatedActivityPanel } from "~/features/admin/components/related-activity-panel";
import { ReportDetail } from "~/features/admin/components/report-detail";
import {
  handleAdminReportActionRoute,
  loadAdminReportDetailRoute,
} from "~/features/admin/services/admin-route-handlers.service.server";
import { formatMediumDateTime } from "~/lib/date-format";

export async function loader({ context, params, request }: Route.LoaderArgs) {
  return loadAdminReportDetailRoute({
    context,
    reportId: params.reportId,
    request,
  });
}

export async function action({ context, params, request }: Route.ActionArgs) {
  return handleAdminReportActionRoute({
    context,
    reportId: params.reportId,
    request,
  });
}

export function meta() {
  return [{ title: "Admin report detail | Asides" }];
}

export default function AdminReportDetailRoute({
  loaderData,
}: Route.ComponentProps) {
  const actionData = useActionData<typeof action>();

  if (loaderData.status === "not_found") {
    return (
      <AdminShell shell={loaderData.shell}>
        <UnavailableState
          action={
            <Button asChild className="min-h-11 sm:min-h-10" variant="outline">
              <Link to="/admin">
                <ArrowLeft data-icon="inline-start" />
                Back to queue
              </Link>
            </Button>
          }
          description="This report could not be found or is no longer available."
          title="Report not found"
        />
      </AdminShell>
    );
  }

  const { report } = loaderData.detail;

  return (
    <AdminShell shell={loaderData.shell}>
      <div className="flex flex-col gap-6">
        <header className="flex flex-col gap-3 border-b pb-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Button
              asChild
              className="-ml-3.5 w-fit min-h-11 sm:min-h-9"
              size="sm"
              variant="ghost"
            >
              <Link to="/admin">
                <ArrowLeft data-icon="inline-start" />
                Back to queue
              </Link>
            </Button>
            <span className="break-all font-mono text-xs text-muted-foreground">
              {report.id}
            </span>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <h1 className="shrink-0 font-serif text-3xl font-semibold leading-tight tracking-[-0.02em] text-foreground sm:whitespace-nowrap">
              Report review
            </h1>

            <div className="flex flex-wrap items-center gap-2 sm:justify-end">
              <ReportReasonBadge reason={report.reason} />
              <ReportStatusBadge status={report.status} />
              <span className="rounded-md border bg-surface px-2 py-0.5 font-mono text-xs text-muted-foreground">
                {targetTypeLabels[report.targetType]}
              </span>
              <time
                className="font-mono text-xs text-muted-foreground"
                dateTime={report.createdAt}
              >
                {formatMediumDateTime(report.createdAt)}
              </time>
            </div>
          </div>
        </header>

        <div className="grid grid-cols-1 gap-5 sm:gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start xl:grid-cols-[minmax(0,1fr)_24rem]">
          <div className="flex min-w-0 flex-col gap-6">
            <ReportDetail detail={loaderData.detail} />
            <RelatedActivityPanel
              currentReportId={report.id}
              related={loaderData.detail.related}
            />
          </div>

          <aside className="lg:sticky lg:top-6">
            <AdminActionForm
              actionResult={actionData?.adminAction}
              availableActions={loaderData.detail.availableActions}
              key={report.id}
              reportStatus={report.status}
            />
          </aside>
        </div>
      </div>
    </AdminShell>
  );
}

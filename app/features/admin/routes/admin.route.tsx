import { AdminShell } from "~/features/admin/components/admin-shell/admin-shell";
import { ReportQueue } from "~/features/admin/components/report-queue";
import { loadAdminIndexRoute } from "~/features/admin/services/admin-route-handlers.service.server";

import type { Route } from "./+types/admin.route";

export async function loader({ context, request }: Route.LoaderArgs) {
  return loadAdminIndexRoute({ context, request });
}

export function meta() {
  return [{ title: "Admin reports | Asides" }];
}

export default function AdminRoute({ loaderData }: Route.ComponentProps) {
  return (
    <AdminShell shell={loaderData.shell}>
      <ReportQueue queue={loaderData.queue} />
    </AdminShell>
  );
}

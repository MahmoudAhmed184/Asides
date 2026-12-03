import type { Route } from "./+types/cleanup.route";
import {
  isAuthorizedCronRequest,
  runAccountDeletionCleanup,
} from "~/features/ops/services/cleanup.service.server";

const noStoreHeaders = { "Cache-Control": "no-store" };

export async function loader({ request }: Route.LoaderArgs) {
  if (!isAuthorizedCronRequest(request)) {
    return Response.json(
      { status: "unauthorized" as const },
      { headers: noStoreHeaders, status: 401 },
    );
  }

  const outcome = await runAccountDeletionCleanup();

  if (outcome.status === "database_unavailable") {
    return Response.json(outcome, { headers: noStoreHeaders, status: 503 });
  }

  return Response.json(outcome, { headers: noStoreHeaders });
}

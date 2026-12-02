import { data } from "react-router";

import type { Route } from "./+types/cleanup.route";
import {
  isAuthorizedCronRequest,
  runAccountDeletionCleanup,
} from "~/features/ops/services/cleanup.service.server";

export async function loader({ request }: Route.LoaderArgs) {
  if (!isAuthorizedCronRequest(request)) {
    return data({ status: "unauthorized" as const }, { status: 401 });
  }

  const outcome = await runAccountDeletionCleanup();

  if (outcome.status === "database_unavailable") {
    return data(outcome, { status: 503 });
  }

  return data(outcome);
}

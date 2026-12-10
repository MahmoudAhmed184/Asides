import type { Route } from "./+types/realtime-token.route";

import { requireCompletedProfileSessionFromContext } from "~/features/auth/services/auth.service.server";
import { createNotificationRealtimeToken } from "~/features/notifications/services/realtime-publisher.server";

const noStoreHeaders = { "Cache-Control": "private, no-store" };

export function shouldRevalidate() {
  return false;
}

export function loader(
  { context }: Pick<Route.LoaderArgs, "context">,
  mintToken = createNotificationRealtimeToken,
) {
  const session = requireCompletedProfileSessionFromContext(context);

  if (session instanceof Response) {
    return session;
  }

  const tokenPayload = mintToken({ userId: session.user.id });

  if (tokenPayload === undefined) {
    return Response.json(
      { error: "Realtime is not configured." },
      { headers: noStoreHeaders, status: 404 },
    );
  }

  return Response.json(tokenPayload, { headers: noStoreHeaders });
}

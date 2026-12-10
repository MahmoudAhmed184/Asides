import type { Route } from "./+types/push-subscription.route";

import { requireCompletedProfileSessionFromContext } from "~/features/auth/services/auth.service.server";
import {
  getCoarseUserAgentLabel,
  registerPushSubscription,
  removePushSubscription,
  type PushNotificationStore,
} from "~/features/notifications/services/push-notification.server";
import {
  pushSubscriptionCreateSchema,
  pushSubscriptionDeleteSchema,
} from "~/features/notifications/validations/push.validations.server";
import { isWebPushConfigured } from "~/lib/env.server";
import { checkRateLimit } from "~/lib/rate-limit.server";
import { requireTrustedMutationOrigin } from "~/lib/request-origin.server";

const noStoreHeaders = { "Cache-Control": "private, no-store" };
const PUSH_SUBSCRIPTION_HOURLY_MAX = 30;
const HOUR_SECONDS = 60 * 60;

export interface PushSubscriptionRouteDependencies {
  checkLimit?: typeof checkRateLimit;
  isConfigured?: () => boolean;
  register?: typeof registerPushSubscription;
  remove?: typeof removePushSubscription;
  store?: PushNotificationStore;
}

export function shouldRevalidate() {
  return false;
}

export async function action(
  { context, request }: Pick<Route.ActionArgs, "context" | "request">,
  dependencies: PushSubscriptionRouteDependencies = {},
) {
  const originResponse = requireTrustedMutationOrigin(request);

  if (originResponse !== undefined) {
    return originResponse;
  }

  const session = requireCompletedProfileSessionFromContext(context);

  if (session instanceof Response) {
    return session;
  }

  const method = request.method.toUpperCase();

  if (method !== "POST" && method !== "DELETE") {
    return Response.json(
      { error: "Method not allowed." },
      {
        headers: { ...noStoreHeaders, Allow: "POST, DELETE" },
        status: 405,
      },
    );
  }

  const body = await parseJsonBody(request);

  if (body === undefined) {
    return Response.json(
      { error: "Invalid JSON request body." },
      { headers: noStoreHeaders, status: 400 },
    );
  }

  if (method === "DELETE") {
    const parsed = pushSubscriptionDeleteSchema.safeParse(body);

    if (!parsed.success) {
      return Response.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid push subscription." },
        { headers: noStoreHeaders, status: 400 },
      );
    }

    const remove = dependencies.remove ?? removePushSubscription;
    const deleted = await remove({
      userId: session.user.id,
      ...("endpoint" in parsed.data
        ? { endpoint: parsed.data.endpoint }
        : { subscriptionId: parsed.data.id }),
      ...(dependencies.store === undefined ? {} : { store: dependencies.store }),
    });

    return Response.json({ ok: true, deleted }, { headers: noStoreHeaders });
  }

  const isConfigured = dependencies.isConfigured ?? isWebPushConfigured;

  if (!isConfigured()) {
    return Response.json(
      { error: "Web push is not configured." },
      { headers: noStoreHeaders, status: 404 },
    );
  }

  const parsed = pushSubscriptionCreateSchema.safeParse(body);

  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid push subscription." },
      { headers: noStoreHeaders, status: 400 },
    );
  }

  const limit = dependencies.checkLimit ?? checkRateLimit;
  const rateLimit = await limit({
    key: `push-sub:user:${session.user.id}:hourly`,
    max: PUSH_SUBSCRIPTION_HOURLY_MAX,
    windowSeconds: HOUR_SECONDS,
  });

  if (!rateLimit.allowed) {
    return Response.json(
      { error: "Too many push subscription updates. Try again later." },
      {
        headers: {
          ...noStoreHeaders,
          "Retry-After": String(rateLimit.retryAfterSeconds),
        },
        status: 429,
      },
    );
  }

  const register = dependencies.register ?? registerPushSubscription;
  const userAgentLabel = getCoarseUserAgentLabel(
    request.headers.get("user-agent"),
  );
  const result = await register({
    userId: session.user.id,
    endpoint: parsed.data.endpoint,
    p256dh: parsed.data.keys.p256dh,
    auth: parsed.data.keys.auth,
    userAgentLabel,
    ...(dependencies.store === undefined ? {} : { store: dependencies.store }),
  });

  if (result.status === "limit_reached") {
    return Response.json(
      {
        error:
          "Maximum of 10 registered push devices reached. Remove an unused device in notification settings.",
      },
      { headers: noStoreHeaders, status: 409 },
    );
  }

  return Response.json(
    {
      ok: true,
      id: result.id,
      userAgentLabel: result.userAgentLabel,
    },
    { headers: noStoreHeaders },
  );
}

async function parseJsonBody(request: Request): Promise<unknown> {
  try {
    return (await request.json()) as unknown;
  } catch {
    return undefined;
  }
}

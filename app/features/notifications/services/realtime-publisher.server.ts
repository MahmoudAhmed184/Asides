import { createHmac, sign } from "node:crypto";
import { EventEmitter } from "node:events";
import { waitUntil } from "@vercel/functions";

import type { NotificationType } from "~/features/notifications/services/notification.service.server";
import {
  sendWebPushNotificationForSignal,
  type WebPushEnv,
} from "~/features/notifications/services/push-notification.server";
import {
  isSupabaseRealtimeConfigured,
  isWebPushConfigured,
  serverEnv,
  type ServerEnv,
} from "~/lib/env.server";

const REALTIME_TOKEN_TTL_SECONDS = 15 * 60;
const REALTIME_BROADCAST_TIMEOUT_MS = 3_000;
const DEV_NOTIFICATION_EMITTER_KEY = Symbol.for(
  "asides.devNotificationEmitter",
);

export type NotificationRealtimeSignalKind = "created" | "sync";

export interface NotificationRealtimeSignal {
  kind: NotificationRealtimeSignalKind;
  type?: NotificationType | undefined;
}

export interface PublishNotificationSignalInput
  extends NotificationRealtimeSignal {
  recipientUserId: string;
}

export type RealtimeNotificationPublisher = (
  signal: PublishNotificationSignalInput,
) => void;

export interface NotificationRealtimeTokenPayload {
  url: string;
  anonKey: string;
  token: string;
  topic: string;
  expiresAt: string;
}

type RealtimeEnv = Pick<
  ServerEnv,
  | "NODE_ENV"
  | "SUPABASE_URL"
  | "SUPABASE_ANON_KEY"
  | "SUPABASE_SERVICE_ROLE_KEY"
  | "SUPABASE_JWT_SECRET"
  | "SUPABASE_REALTIME_JWT_PRIVATE_KEY"
  | "SUPABASE_REALTIME_JWT_KID"
>;

type PublishSignalEnv = RealtimeEnv & Partial<WebPushEnv>;

export function getNotificationChannelTopic(userId: string) {
  return `user:${userId}:notifications`;
}

export function getSupabaseRealtimeSocketUrl(supabaseUrl: string) {
  const url = new URL(supabaseUrl);
  url.protocol = url.protocol === "http:" ? "ws:" : "wss:";
  const basePath = url.pathname.replace(/\/+$/, "");
  url.pathname = basePath.endsWith("/realtime/v1")
    ? basePath
    : `${basePath}/realtime/v1`;

  return url.toString();
}

export function isDevNotificationStreamEnabled(
  environment: RealtimeEnv = serverEnv,
) {
  return (
    !isSupabaseRealtimeConfigured(environment) &&
    environment.NODE_ENV !== "production"
  );
}

export function createNotificationRealtimeToken({
  environment = serverEnv,
  now = new Date(),
  userId,
}: {
  userId: string;
  environment?: RealtimeEnv;
  now?: Date;
}): NotificationRealtimeTokenPayload | undefined {
  if (
    !isSupabaseRealtimeConfigured(environment) ||
    environment.SUPABASE_URL === undefined ||
    environment.SUPABASE_ANON_KEY === undefined
  ) {
    return undefined;
  }

  const issuedAtSeconds = Math.floor(now.getTime() / 1000);
  const expiresAtSeconds = issuedAtSeconds + REALTIME_TOKEN_TTL_SECONDS;
  const payload = {
    sub: userId,
    role: "authenticated",
    aud: "authenticated",
    iat: issuedAtSeconds,
    exp: expiresAtSeconds,
  };
  const token = signRealtimeJwt({ environment, payload });

  return {
    url: getSupabaseRealtimeSocketUrl(environment.SUPABASE_URL),
    anonKey: environment.SUPABASE_ANON_KEY,
    token,
    topic: getNotificationChannelTopic(userId),
    expiresAt: new Date(expiresAtSeconds * 1000).toISOString(),
  };
}

export function publishNotificationSignal(
  signal: PublishNotificationSignalInput,
  options: {
    environment?: PublishSignalEnv;
    fetchImpl?: typeof fetch;
    sendPushFn?: typeof sendWebPushNotificationForSignal;
    waitUntilFn?: (promise: Promise<unknown>) => void;
  } = {},
) {
  const environment = options.environment ?? serverEnv;

  if (isSupabaseRealtimeConfigured(environment)) {
    runInBackground(
      sendSupabaseBroadcastSignal({
        environment,
        fetchImpl: options.fetchImpl,
        signal,
      }),
      options.waitUntilFn,
    );
  } else if (environment.NODE_ENV !== "production") {
    emitDevNotificationSignal(signal);
  }

  if (
    signal.kind === "created" &&
    signal.type !== undefined &&
    isWebPushConfigured(environment)
  ) {
    const dispatchWebPush =
      options.sendPushFn ?? sendWebPushNotificationForSignal;
    runInBackground(
      dispatchWebPush({
        environment: {
          APP_URL: environment.APP_URL ?? serverEnv.APP_URL,
          DATABASE_URL: environment.DATABASE_URL,
          VAPID_PUBLIC_KEY: environment.VAPID_PUBLIC_KEY,
          VAPID_PRIVATE_KEY: environment.VAPID_PRIVATE_KEY,
          VAPID_SUBJECT: environment.VAPID_SUBJECT,
        },
        signal,
      }),
      options.waitUntilFn,
    );
  }
}

export async function sendSupabaseBroadcastSignal({
  environment = serverEnv,
  fetchImpl = fetch,
  signal,
  timeoutMs = REALTIME_BROADCAST_TIMEOUT_MS,
}: {
  signal: PublishNotificationSignalInput;
  environment?: RealtimeEnv | undefined;
  fetchImpl?: typeof fetch | undefined;
  timeoutMs?: number | undefined;
}) {
  if (
    environment.SUPABASE_URL === undefined ||
    environment.SUPABASE_SERVICE_ROLE_KEY === undefined
  ) {
    return;
  }

  const endpoint = `${environment.SUPABASE_URL.replace(/\/+$/, "")}/realtime/v1/api/broadcast`;
  const serviceRoleKey = environment.SUPABASE_SERVICE_ROLE_KEY;
  const payload: NotificationRealtimeSignal =
    signal.type === undefined
      ? { kind: signal.kind }
      : { kind: signal.kind, type: signal.type };
  // Supabase sb_secret_* keys authenticate via apikey only; legacy service_role JWTs also accept Bearer auth.
  const headers: Record<string, string> = isJwtToken(serviceRoleKey)
    ? {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
        "Content-Type": "application/json",
      }
    : {
        apikey: serviceRoleKey,
        "Content-Type": "application/json",
      };

  try {
    const response = await fetchImpl(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify({
        messages: [
          {
            topic: getNotificationChannelTopic(signal.recipientUserId),
            event: "notification",
            private: true,
            payload,
          },
        ],
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!response.ok) {
      console.error("realtime_broadcast_failed", {
        status: response.status,
      });
    }
  } catch (error) {
    const errorName =
      typeof error === "object" && error !== null && "name" in error
        ? (error as { name?: unknown }).name
        : undefined;
    const category =
      errorName === "TimeoutError" || errorName === "AbortError"
        ? "timeout"
        : "network";
    console.error("realtime_broadcast_failed", { category });
  }
}

export function subscribeDevNotificationSignals(
  recipientUserId: string,
  listener: (signal: NotificationRealtimeSignal) => void,
) {
  const emitter = getDevNotificationEmitter();
  const topic = getNotificationChannelTopic(recipientUserId);
  emitter.on(topic, listener);

  return () => {
    emitter.off(topic, listener);
  };
}

export function emitDevNotificationSignal(
  signal: PublishNotificationSignalInput,
) {
  const payload: NotificationRealtimeSignal =
    signal.type === undefined
      ? { kind: signal.kind }
      : { kind: signal.kind, type: signal.type };
  getDevNotificationEmitter().emit(
    getNotificationChannelTopic(signal.recipientUserId),
    payload,
  );
}

function runInBackground(
  promise: Promise<unknown>,
  waitUntilFn?: (promise: Promise<unknown>) => void,
) {
  const safePromise = promise.catch(() => undefined);

  if (waitUntilFn !== undefined) {
    waitUntilFn(safePromise);
    return;
  }

  if (process.env.VERCEL !== undefined) {
    waitUntil(safePromise);
  }
}

function signRealtimeJwt({
  environment,
  payload,
}: {
  environment: RealtimeEnv;
  payload: Record<string, string | number>;
}) {
  const encodedPayload = encodeBase64UrlJson(payload);

  if (
    environment.SUPABASE_REALTIME_JWT_PRIVATE_KEY !== undefined &&
    environment.SUPABASE_REALTIME_JWT_KID !== undefined
  ) {
    const encodedHeader = encodeBase64UrlJson({
      alg: "ES256",
      typ: "JWT",
      kid: environment.SUPABASE_REALTIME_JWT_KID,
    });
    const signingInput = `${encodedHeader}.${encodedPayload}`;
    const signature = sign("sha256", Buffer.from(signingInput), {
      key: environment.SUPABASE_REALTIME_JWT_PRIVATE_KEY,
      dsaEncoding: "ieee-p1363",
    }).toString("base64url");

    return `${signingInput}.${signature}`;
  }

  const secret = environment.SUPABASE_JWT_SECRET;

  if (secret === undefined) {
    throw new Error("Supabase Realtime JWT signing key is not configured.");
  }

  const encodedHeader = encodeBase64UrlJson({
    alg: "HS256",
    typ: "JWT",
  });
  const signingInput = `${encodedHeader}.${encodedPayload}`;
  const signature = createHmac("sha256", secret)
    .update(signingInput)
    .digest("base64url");

  return `${signingInput}.${signature}`;
}

function encodeBase64UrlJson(value: Record<string, string | number>) {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
}

function isJwtToken(value: string) {
  return /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value);
}

function getDevNotificationEmitter() {
  const globals = globalThis as Record<symbol, EventEmitter | undefined>;

  if (globals[DEV_NOTIFICATION_EMITTER_KEY] === undefined) {
    const emitter = new EventEmitter();
    emitter.setMaxListeners(0);
    globals[DEV_NOTIFICATION_EMITTER_KEY] = emitter;
  }

  return globals[DEV_NOTIFICATION_EMITTER_KEY];
}

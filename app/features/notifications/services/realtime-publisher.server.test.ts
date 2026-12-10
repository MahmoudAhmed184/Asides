import { createHmac, generateKeyPairSync, verify } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { generateVAPIDKeys } from "web-push";

import {
  createNotificationRealtimeToken,
  publishNotificationSignal,
  sendSupabaseBroadcastSignal,
  subscribeDevNotificationSignals,
} from "~/features/notifications/services/realtime-publisher.server";
import { parseServerEnv } from "~/lib/env.server";

const now = new Date("2026-06-01T12:00:00.000Z");

describe("realtime-publisher.server", () => {
  it("mints short-lived HS256 JWTs with sub and authenticated claims", () => {
    const environment = parseServerEnv({
      SUPABASE_URL: "https://project.supabase.co",
      SUPABASE_ANON_KEY: "anon_key_1",
      SUPABASE_SERVICE_ROLE_KEY: "service_role_key_1",
      SUPABASE_JWT_SECRET: "super-secret-jwt-key-value",
    });

    const tokenPayload = createNotificationRealtimeToken({
      environment,
      now,
      userId: "user_better_auth_123",
    });

    expect(tokenPayload).toMatchObject({
      url: "wss://project.supabase.co/realtime/v1",
      anonKey: "anon_key_1",
      topic: "user:user_better_auth_123:notifications",
      expiresAt: "2026-06-01T12:15:00.000Z",
    });

    if (tokenPayload === undefined) {
      throw new Error("Expected tokenPayload to be defined");
    }
    expect(typeof tokenPayload.token).toBe("string");

    const [encodedHeader = "", encodedClaims = "", signature = ""] =
      tokenPayload.token.split(".");
    expect(decodeJwtPart(encodedHeader)).toEqual({
      alg: "HS256",
      typ: "JWT",
    });
    expect(decodeJwtPart(encodedClaims)).toEqual({
      sub: "user_better_auth_123",
      role: "authenticated",
      aud: "authenticated",
      iat: Math.floor(now.getTime() / 1000),
      exp: Math.floor(now.getTime() / 1000) + 900,
    });

    const expectedSignature = createHmac("sha256", "super-secret-jwt-key-value")
      .update(`${encodedHeader}.${encodedClaims}`)
      .digest("base64url");
    expect(signature).toBe(expectedSignature);
  });

  it("mints verifiable ES256 JWTs with kid when EC signing keys are configured", () => {
    const { privateKey, publicKey } = generateKeyPairSync("ec", {
      namedCurve: "prime256v1",
    });
    const environment = parseServerEnv({
      SUPABASE_URL: "https://project.supabase.co",
      SUPABASE_ANON_KEY: "anon_key_1",
      SUPABASE_SERVICE_ROLE_KEY: "service_role_key_1",
      SUPABASE_REALTIME_JWT_PRIVATE_KEY: privateKey.export({
        type: "pkcs8",
        format: "pem",
      }),
      SUPABASE_REALTIME_JWT_KID: "signing-key-1",
    });

    const tokenPayload = createNotificationRealtimeToken({
      environment,
      now,
      userId: "user_es256_1",
    });

    if (tokenPayload === undefined) {
      throw new Error("Expected tokenPayload to be defined");
    }

    const [encodedHeader = "", encodedClaims = "", encodedSignature = ""] =
      tokenPayload.token.split(".");
    expect(decodeJwtPart(encodedHeader)).toEqual({
      alg: "ES256",
      typ: "JWT",
      kid: "signing-key-1",
    });

    const signatureValid = verify(
      "sha256",
      Buffer.from(`${encodedHeader}.${encodedClaims}`),
      { key: publicKey, dsaEncoding: "ieee-p1363" },
      Buffer.from(encodedSignature, "base64url"),
    );
    expect(signatureValid).toBe(true);
  });

  it("posts private non-PII broadcast messages using Bearer + apikey for legacy service_role JWTs", async () => {
    const legacyServiceRoleJwt =
      "eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.signature";
    const environment = parseServerEnv({
      SUPABASE_URL: "https://project.supabase.co/",
      SUPABASE_ANON_KEY: "anon_key_1",
      SUPABASE_SERVICE_ROLE_KEY: legacyServiceRoleJwt,
      SUPABASE_JWT_SECRET: "super-secret-jwt-key-value",
    });
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(null, { status: 202 }));

    await sendSupabaseBroadcastSignal({
      environment,
      fetchImpl: fetchMock,
      signal: {
        recipientUserId: "user_1",
        kind: "created",
        type: "question_received",
      },
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const firstCall = fetchMock.mock.calls[0];
    if (firstCall === undefined) {
      throw new Error("Expected fetchMock to have been called");
    }
    const [url, init] = firstCall;
    expect(url).toBe("https://project.supabase.co/realtime/v1/api/broadcast");
    expect(init?.method).toBe("POST");
    expect(init?.headers).toEqual({
      apikey: legacyServiceRoleJwt,
      Authorization: `Bearer ${legacyServiceRoleJwt}`,
      "Content-Type": "application/json",
    });
    expect(typeof init?.body).toBe("string");
    expect(JSON.parse(init?.body as string)).toEqual({
      messages: [
        {
          topic: "user:user_1:notifications",
          event: "notification",
          private: true,
          payload: {
            kind: "created",
            type: "question_received",
          },
        },
      ],
    });
  });

  it("authenticates modern sb_secret_* keys via apikey only without Bearer header", async () => {
    const environment = parseServerEnv({
      SUPABASE_URL: "https://project.supabase.co/",
      SUPABASE_ANON_KEY: "sb_publishable_test_key",
      SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test_key_123",
      SUPABASE_JWT_SECRET: "super-secret-jwt-key-value",
    });
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(null, { status: 202 }));

    await sendSupabaseBroadcastSignal({
      environment,
      fetchImpl: fetchMock,
      signal: {
        recipientUserId: "user_1",
        kind: "sync",
      },
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0] ?? [];
    expect(init?.headers).toEqual({
      apikey: "sb_secret_test_key_123",
      "Content-Type": "application/json",
    });
  });

  it("swallows network and HTTP errors gracefully without throwing", async () => {
    const environment = parseServerEnv({
      SUPABASE_URL: "https://project.supabase.co",
      SUPABASE_ANON_KEY: "anon_key_1",
      SUPABASE_SERVICE_ROLE_KEY: "service_role_key_1",
      SUPABASE_JWT_SECRET: "super-secret-jwt-key-value",
    });
    const errorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);

    try {
      await expect(
        sendSupabaseBroadcastSignal({
          environment,
          fetchImpl: () => Promise.resolve(new Response(null, { status: 500 })),
          signal: { recipientUserId: "user_1", kind: "sync" },
        }),
      ).resolves.toBeUndefined();

      await expect(
        sendSupabaseBroadcastSignal({
          environment,
          fetchImpl: () => Promise.reject(new DOMException("Timed out", "TimeoutError")),
          signal: { recipientUserId: "user_1", kind: "sync" },
        }),
      ).resolves.toBeUndefined();

      expect(errorSpy).toHaveBeenCalledWith("realtime_broadcast_failed", {
        status: 500,
      });
      expect(errorSpy).toHaveBeenCalledWith("realtime_broadcast_failed", {
        category: "timeout",
      });
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("dispatches background broadcasts via waitUntil and emits local dev events when unconfigured", () => {
    const environment = parseServerEnv({
      SUPABASE_URL: "https://project.supabase.co",
      SUPABASE_ANON_KEY: "anon_key_1",
      SUPABASE_SERVICE_ROLE_KEY: "service_role_key_1",
      SUPABASE_JWT_SECRET: "super-secret-jwt-key-value",
    });
    const queuedPromises: Promise<unknown>[] = [];

    publishNotificationSignal(
      { recipientUserId: "user_1", kind: "sync" },
      {
        environment,
        fetchImpl: () => Promise.resolve(new Response(null, { status: 202 })),
        waitUntilFn: (promise) => queuedPromises.push(promise),
      },
    );
    expect(queuedPromises).toHaveLength(1);

    const received: unknown[] = [];
    const unsubscribe = subscribeDevNotificationSignals("user_dev_1", (signal) =>
      received.push(signal),
    );
    try {
      publishNotificationSignal(
        {
          recipientUserId: "user_dev_1",
          kind: "created",
          type: "question_received",
        },
        { environment: parseServerEnv({ NODE_ENV: "development" }) },
      );
      expect(received).toEqual([
        { kind: "created", type: "question_received" },
      ]);
    } finally {
      unsubscribe();
    }
  });

  it("dispatches Web Push alongside Realtime only for created signals when VAPID is configured", () => {
    const vapidKeys = generateVAPIDKeys();
    const environment = parseServerEnv({
      NODE_ENV: "development",
      VAPID_PUBLIC_KEY: vapidKeys.publicKey,
      VAPID_PRIVATE_KEY: vapidKeys.privateKey,
      VAPID_SUBJECT: "mailto:support@asides.example",
    });
    const queuedPromises: Promise<unknown>[] = [];
    const sendPushFn = vi.fn().mockResolvedValue(undefined);

    publishNotificationSignal(
      {
        recipientUserId: "user_1",
        kind: "created",
        type: "question_received",
      },
      {
        environment,
        sendPushFn,
        waitUntilFn: (promise) => queuedPromises.push(promise),
      },
    );

    expect(sendPushFn).toHaveBeenCalledTimes(1);
    expect(queuedPromises).toHaveLength(1);

    publishNotificationSignal(
      { recipientUserId: "user_1", kind: "sync" },
      {
        environment,
        sendPushFn,
        waitUntilFn: (promise) => queuedPromises.push(promise),
      },
    );

    expect(sendPushFn).toHaveBeenCalledTimes(1);
  });
});

function decodeJwtPart(segment: string) {
  return JSON.parse(Buffer.from(segment, "base64url").toString("utf8")) as Record<
    string,
    unknown
  >;
}

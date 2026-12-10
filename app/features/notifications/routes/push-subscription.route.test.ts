import { randomBytes } from "node:crypto";
import { describe, expect, it, vi } from "vitest";

import type { CompletedProfileSessionSummary } from "~/features/auth/services/auth.service.server";
import {
  action,
  shouldRevalidate,
} from "~/features/notifications/routes/push-subscription.route";

const validP256dh = Buffer.concat([
  Buffer.from([0x04]),
  randomBytes(64),
]).toString("base64url");
const validAuth = randomBytes(16).toString("base64url");

describe("push subscription route", () => {
  it("disables automatic revalidation", () => {
    expect(shouldRevalidate()).toBe(false);
  });

  it("rejects untrusted browser origins and redirects anonymous sessions", async () => {
    const untrustedResponse = await action({
      context: createSessionContext(completedSession),
      request: new Request(
        "http://localhost:5173/api/notifications/push-subscription",
        {
          method: "POST",
          headers: { Origin: "https://evil.example" },
          body: "{}",
        },
      ),
    });
    expect(untrustedResponse.status).toBe(403);

    const anonymousResponse = await action({
      context: createSessionContext({ status: "anonymous" }),
      request: new Request(
        "http://localhost:5173/api/notifications/push-subscription",
        { method: "POST", body: "{}" },
      ),
    });
    expect(anonymousResponse.status).toBe(302);
    expect(anonymousResponse.headers.get("Location")).toBe("/login");
  });

  it("returns 404 when Web Push is not configured", async () => {
    const response = await action(
      {
        context: createSessionContext(completedSession),
        request: new Request(
          "http://localhost:5173/api/notifications/push-subscription",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              endpoint: "https://fcm.googleapis.com/fcm/send/1",
              keys: { p256dh: validP256dh, auth: validAuth },
            }),
          },
        ),
      },
      { isConfigured: () => false },
    );

    expect(response.status).toBe(404);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  });

  it("rejects invalid endpoints and enforces the 10-device cap", async () => {
    const invalidEndpointResponse = await action(
      {
        context: createSessionContext(completedSession),
        request: new Request(
          "http://localhost:5173/api/notifications/push-subscription",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              endpoint: "https://127.0.0.1/push",
              keys: { p256dh: validP256dh, auth: validAuth },
            }),
          },
        ),
      },
      {
        isConfigured: () => true,
        checkLimit: () => Promise.resolve({ allowed: true, remaining: 29, resetAt: new Date() }),
      },
    );
    expect(invalidEndpointResponse.status).toBe(400);

    const capResponse = await action(
      {
        context: createSessionContext(completedSession),
        request: new Request(
          "http://localhost:5173/api/notifications/push-subscription",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              endpoint: "https://fcm.googleapis.com/fcm/send/11",
              keys: { p256dh: validP256dh, auth: validAuth },
            }),
          },
        ),
      },
      {
        isConfigured: () => true,
        checkLimit: () => Promise.resolve({ allowed: true, remaining: 29, resetAt: new Date() }),
        register: () => Promise.resolve({ status: "limit_reached" }),
      },
    );
    expect(capResponse.status).toBe(409);
  });

  it("registers and deletes subscriptions with coarse UA label and private no-store headers", async () => {
    const register = vi.fn().mockResolvedValue({
      status: "saved",
      id: "sub_1",
      userAgentLabel: "Chrome on macOS",
    });

    const postResponse = await action(
      {
        context: createSessionContext(completedSession),
        request: new Request(
          "http://localhost:5173/api/notifications/push-subscription",
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "User-Agent":
                "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/135.0.0.0 Safari/537.36",
            },
            body: JSON.stringify({
              endpoint: "https://fcm.googleapis.com/fcm/send/abc",
              keys: { p256dh: validP256dh, auth: validAuth },
            }),
          },
        ),
      },
      {
        isConfigured: () => true,
        checkLimit: () => Promise.resolve({ allowed: true, remaining: 29, resetAt: new Date() }),
        register,
      },
    );

    expect(postResponse.status).toBe(200);
    expect(postResponse.headers.get("Cache-Control")).toBe("private, no-store");
    expect(register).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "user-1",
        endpoint: "https://fcm.googleapis.com/fcm/send/abc",
        userAgentLabel: "Chrome on macOS",
      }),
    );
    await expect(postResponse.json()).resolves.toEqual({
      ok: true,
      id: "sub_1",
      userAgentLabel: "Chrome on macOS",
    });

    const remove = vi.fn().mockResolvedValue(true);
    const deleteResponse = await action(
      {
        context: createSessionContext(completedSession),
        request: new Request(
          "http://localhost:5173/api/notifications/push-subscription",
          {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              endpoint: "https://fcm.googleapis.com/fcm/send/abc",
            }),
          },
        ),
      },
      { remove },
    );

    expect(deleteResponse.status).toBe(200);
    expect(remove).toHaveBeenCalledWith({
      userId: "user-1",
      endpoint: "https://fcm.googleapis.com/fcm/send/abc",
    });
    await expect(deleteResponse.json()).resolves.toEqual({
      ok: true,
      deleted: true,
    });
  });
});

function createSessionContext(session: unknown) {
  return {
    get: () => session,
  } as unknown as Parameters<typeof action>[0]["context"];
}

const completedSession = {
  status: "authenticated",
  user: {
    id: "user-1",
    email: "person@example.test",
    name: "Person",
    image: undefined,
  },
  profileStatus: "complete",
  suspensionStatus: "none",
  profile: {
    id: "profile-1",
    username: "person",
    displayName: "Person",
    avatarUrl: null,
  },
} satisfies CompletedProfileSessionSummary;

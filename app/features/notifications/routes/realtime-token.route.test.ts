import { describe, expect, it, vi } from "vitest";

import type { CompletedProfileSessionSummary } from "~/features/auth/services/auth.service.server";
import {
  loader,
  shouldRevalidate,
} from "~/features/notifications/routes/realtime-token.route";

describe("realtime notification token route", () => {
  it("disables automatic route revalidation", () => {
    expect(shouldRevalidate()).toBe(false);
  });

  it("redirects anonymous or incomplete sessions without minting a token", () => {
    const mintToken = vi.fn();

    const anonymousResponse = loader(
      { context: createSessionContext({ status: "anonymous" }) },
      mintToken,
    );
    expect(anonymousResponse.status).toBe(302);
    expect(anonymousResponse.headers.get("Location")).toBe("/login");

    const incompleteResponse = loader(
      {
        context: createSessionContext({
          status: "authenticated",
          profileStatus: "incomplete",
          suspensionStatus: "none",
          user: {
            id: "user_incomplete",
            email: "incomplete@example.test",
            name: "Incomplete",
            image: undefined,
          },
        }),
      },
      mintToken,
    );
    expect(incompleteResponse.status).toBe(302);
    expect(incompleteResponse.headers.get("Location")).toBe("/setup");
    expect(mintToken).not.toHaveBeenCalled();
  });

  it("returns 404 with no-store headers when Supabase Realtime is unconfigured", async () => {
    const response = loader(
      { context: createSessionContext(completedSession) },
      () => undefined,
    );

    expect(response.status).toBe(404);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    await expect(response.json()).resolves.toEqual({
      error: "Realtime is not configured.",
    });
  });

  it("mints a short-lived token payload for completed sessions with private no-store headers", async () => {
    const mintToken = vi.fn(() => ({
      url: "wss://project.supabase.co/realtime/v1",
      anonKey: "anon_key",
      token: "signed.jwt.token",
      topic: "user:user-1:notifications",
      expiresAt: "2026-06-01T12:15:00.000Z",
    }));

    const response = loader(
      { context: createSessionContext(completedSession) },
      mintToken,
    );

    expect(mintToken).toHaveBeenCalledWith({ userId: "user-1" });
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    await expect(response.json()).resolves.toEqual({
      url: "wss://project.supabase.co/realtime/v1",
      anonKey: "anon_key",
      token: "signed.jwt.token",
      topic: "user:user-1:notifications",
      expiresAt: "2026-06-01T12:15:00.000Z",
    });
  });
});

function createSessionContext(session: unknown) {
  return {
    get: () => session,
  } as unknown as Parameters<typeof loader>[0]["context"];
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

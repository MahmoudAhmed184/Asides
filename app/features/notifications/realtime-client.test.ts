import { afterEach, describe, expect, it, vi } from "vitest";

import {
  getRealtimeToastConfig,
  parseClientNotificationSignal,
  resolveRealtimeMode,
  showRealtimeNotificationToast,
  startNotificationRealtimeController,
} from "~/features/notifications/realtime-client";

const toastMock = vi.hoisted(() => ({
  info: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: toastMock,
}));

describe("realtime-client", () => {
  afterEach(() => {
    vi.useRealTimers();
    toastMock.info.mockClear();
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "visible",
    });
  });

  it("resolves realtime mode cleanly across Supabase, dev SSE, and polling", () => {
    expect(
      resolveRealtimeMode({
        realtimeEnabled: true,
        realtimeDevStreamEnabled: true,
      }),
    ).toBe("supabase");
    expect(
      resolveRealtimeMode({
        realtimeEnabled: false,
        realtimeDevStreamEnabled: true,
      }),
    ).toBe("dev_sse");
    expect(
      resolveRealtimeMode({
        realtimeEnabled: false,
        realtimeDevStreamEnabled: false,
      }),
    ).toBe("polling");
  });

  it("validates incoming notification signal payloads strictly", () => {
    expect(
      parseClientNotificationSignal({
        kind: "created",
        type: "question_received",
      }),
    ).toEqual({ kind: "created", type: "question_received" });
    expect(parseClientNotificationSignal({ kind: "sync" })).toEqual({
      kind: "sync",
    });
    expect(parseClientNotificationSignal({ kind: "invalid" })).toBeUndefined();
    expect(parseClientNotificationSignal(null)).toBeUndefined();
  });

  it("builds calm toast copy without private text and suppresses redundant route toasts", () => {
    expect(
      getRealtimeToastConfig({
        pathname: "/feed",
        signal: { kind: "created", type: "question_received" },
      }),
    ).toEqual({
      message: "New question in your inbox",
      href: "/inbox",
    });
    expect(
      getRealtimeToastConfig({
        pathname: "/inbox",
        signal: { kind: "created", type: "question_received" },
      }),
    ).toBeUndefined();
    expect(
      getRealtimeToastConfig({
        pathname: "/notifications",
        signal: { kind: "created", type: "question_answered" },
      }),
    ).toBeUndefined();
    expect(
      getRealtimeToastConfig({
        pathname: "/feed",
        signal: { kind: "created", type: "answer_liked" },
      }),
    ).toBeUndefined();
  });

  it("mounts and renders a Sonner toast with a View navigation action", async () => {
    const onNavigate = vi.fn();

    showRealtimeNotificationToast({
      pathname: "/feed",
      signal: { kind: "created", type: "question_received" },
      onNavigate,
    });

    await vi.waitFor(() => {
      expect(toastMock.info).toHaveBeenCalledTimes(1);
    });

    const firstCall = toastMock.info.mock.calls[0] as
      | [string, { id?: string; action: { label: string; onClick: () => void } }]
      | undefined;
    expect(firstCall?.[0]).toBe("New question in your inbox");
    expect(firstCall?.[1].id).toBe("asides:realtime-notification");
    expect(firstCall?.[1].action.label).toBe("View");
    firstCall?.[1].action.onClick();
    expect(onNavigate).toHaveBeenCalledWith("/inbox");
  });

  it("proactively refreshes the realtime JWT at ~80% of TTL via setAuth", async () => {
    vi.useFakeTimers();
    const nowMs = Date.UTC(2026, 5, 1, 12, 0, 0);
    vi.setSystemTime(nowMs);

    const setAuthMock = vi.fn().mockResolvedValue(undefined);
    const fetchToken = vi
      .fn()
      .mockResolvedValueOnce({
        url: "wss://project.supabase.co/realtime/v1",
        anonKey: "anon",
        token: "jwt_initial",
        topic: "user:u1:notifications",
        expiresAt: new Date(nowMs + 900_000).toISOString(),
      })
      .mockResolvedValueOnce({
        url: "wss://project.supabase.co/realtime/v1",
        anonKey: "anon",
        token: "jwt_refreshed",
        topic: "user:u1:notifications",
        expiresAt: new Date(nowMs + 720_000 + 900_000).toISOString(),
      });

    const cleanup = startNotificationRealtimeController({
      mode: "supabase",
      onSignal: vi.fn(),
      dependencies: {
        createBroadcastChannel: undefined,
        fetchToken,
        createRealtimeClient: (() => ({
          setAuth: setAuthMock,
          disconnect: vi.fn().mockResolvedValue("ok"),
          removeChannel: vi.fn().mockResolvedValue("ok"),
          channel: () => ({
            on: () => ({
              subscribe: (cb: (status: string) => void) => {
                cb("SUBSCRIBED");
                return {};
              },
            }),
          }),
        })) as never,
      },
    });

    await vi.advanceTimersByTimeAsync(0);
    expect(setAuthMock).toHaveBeenCalledWith("jwt_initial");

    // Advance 80% of 900s = 720s (12 minutes)
    await vi.advanceTimersByTimeAsync(720_000);

    expect(fetchToken).toHaveBeenCalledTimes(2);
    expect(setAuthMock).toHaveBeenCalledWith("jwt_refreshed");

    cleanup();
  });
});

import { act, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { AppShellData } from "~/types/app-shell-data";

const routerState = vi.hoisted(() => ({
  fetcherData: undefined as
    | { profileHref: string; unreadNotificationCount: number }
    | undefined,
  fetcherLoad: vi.fn(),
  fetcherState: "idle",
  locationPathname: "/feed",
  navigate: vi.fn(),
  navigationPathname: undefined as string | undefined,
}));

vi.mock("react-router", async () => {
  const actual = await vi.importActual("react-router");

  return {
    ...(actual as object),
    Link({ children, prefetch, to, ...props }: Record<string, unknown>) {
      return (
        <a
          {...props}
          data-prefetch={String(prefetch)}
          href={String(to)}
        >
          {children as ReactNode}
        </a>
      );
    },
    useLocation: () => ({ pathname: routerState.locationPathname }),
    useNavigate: () => routerState.navigate,
    useNavigation: () => ({
      location:
        routerState.navigationPathname === undefined
          ? undefined
          : { pathname: routerState.navigationPathname },
      state:
        routerState.navigationPathname === undefined ? "idle" : "loading",
    }),
    useFetcher: () => ({
      data: routerState.fetcherData,
      load: routerState.fetcherLoad,
      state: routerState.fetcherState,
    }),
  };
});

import { AppShell } from "~/components/layout/app-shell/app-shell-frame";
import {
  AppNavigation,
  AppShellDataProvider,
  AppShellNavigationHost,
} from "~/components/layout/app-shell/app-shell-navigation-host";
import { AppShellDataContext } from "~/components/layout/app-shell/app-shell-data-context";

describe("AppShell navigation", () => {
  afterEach(() => {
    vi.useRealTimers();
    routerState.fetcherData = undefined;
    routerState.fetcherLoad.mockClear();
    routerState.fetcherState = "idle";
    routerState.locationPathname = "/feed";
    routerState.navigate.mockClear();
    routerState.navigationPathname = undefined;
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "visible",
    });
  });

  it("keeps the rendered page active while marking the pending destination", () => {
    routerState.locationPathname = "/feed";
    routerState.navigationPathname = "/notifications";

    render(
      <AppShellDataProvider shell={shellData}>
        <AppShell>
          <div>Page</div>
        </AppShell>
        <AppNavigation />
      </AppShellDataProvider>,
    );

    expect(screen.getByRole("link", { name: "Feed" })).toHaveAttribute(
      "data-active",
    );
    expect(
      screen.getByRole("link", { name: "Notifications" }),
    ).not.toHaveAttribute("data-active");
    expect(
      screen.getByRole("link", { name: "Notifications" }),
    ).toHaveAttribute("data-pending");
  });

  it("prefetches navbar destinations only after user intent", () => {
    routerState.locationPathname = "/feed";
    routerState.navigationPathname = undefined;

    render(
      <AppShellDataProvider shell={shellData}>
        <AppNavigation />
      </AppShellDataProvider>,
    );

    for (const name of [
      "Feed",
      "Inbox",
      "Notifications",
      "Profile",
      "Settings",
    ]) {
      expect(screen.getByRole("link", { name })).toHaveAttribute(
        "data-prefetch",
        "intent",
      );
    }
  });

  it("refreshes only the unread notification count while visible", () => {
    vi.useFakeTimers();
    routerState.locationPathname = "/feed";
    routerState.navigationPathname = undefined;

    render(
      <AppShellDataProvider shell={shellData}>
        <AppNavigation />
      </AppShellDataProvider>,
    );

    vi.advanceTimersByTime(60_000);

    expect(routerState.fetcherLoad).toHaveBeenCalledOnce();
    expect(routerState.fetcherLoad).toHaveBeenCalledWith(
      "/api/notifications/unread-count",
    );
  });

  it("uses the fetched unread count for the notification indicator", () => {
    routerState.fetcherData = {
      profileHref: shellData.profileHref,
      unreadNotificationCount: 0,
    };

    render(
      <AppShellDataProvider shell={shellData}>
        <AppNavigation />
      </AppShellDataProvider>,
    );

    expect(
      screen
        .getByRole("link", { name: "Notifications" })
        .querySelector("[aria-hidden='true'].bg-accent"),
    ).not.toBeInTheDocument();
  });

  it("polls and notifies unread count updates via AppShellNavigationHost", () => {
    vi.useFakeTimers();
    const onUnreadCountChange = vi.fn();
    routerState.fetcherData = {
      profileHref: shellData.profileHref,
      unreadNotificationCount: 3,
    };

    render(
      <AppShellDataContext.Provider value={shellData}>
        <AppShellNavigationHost onUnreadCountChange={onUnreadCountChange} />
      </AppShellDataContext.Provider>,
    );

    expect(onUnreadCountChange).toHaveBeenCalledWith({
      profileHref: shellData.profileHref,
      unreadNotificationCount: 3,
    });

    vi.advanceTimersByTime(60_000);

    expect(routerState.fetcherLoad).toHaveBeenCalledWith(
      "/api/notifications/unread-count",
    );
  });

  it("syncs across BroadcastChannel, disconnects when hidden >30s, reconnects when visible, and falls back to 30s polling after 3 failures", async () => {
    vi.useFakeTimers();

    let subscribeCallback: ((status: string) => void) | undefined;
    let broadcastListener: ((message: unknown) => void) | undefined;
    const disconnectMock = vi.fn().mockResolvedValue("ok");
    const removeChannelMock = vi.fn().mockResolvedValue("ok");
    const setAuthMock = vi.fn().mockResolvedValue(undefined);
    const postedBroadcastMessages: unknown[] = [];
    let broadcastChannelInstance:
      | {
          onmessage: ((event: MessageEvent<unknown>) => void) | null;
          postMessage: (data: unknown) => void;
          close: () => void;
        }
      | undefined;

    const createRealtimeClient = vi.fn(() => ({
      setAuth: setAuthMock,
      disconnect: disconnectMock,
      removeChannel: removeChannelMock,
      channel: () => ({
        on: (
          _type: string,
          _filter: unknown,
          cb: (message: unknown) => void,
        ) => {
          broadcastListener = cb;
          return {
            subscribe: (statusCb: (status: string) => void) => {
              subscribeCallback = statusCb;
              statusCb("SUBSCRIBED");
              return {};
            },
          };
        },
      }),
    }));

    const fetchToken = vi.fn().mockResolvedValue({
      url: "wss://project.supabase.co/realtime/v1",
      anonKey: "anon_key",
      token: "jwt_1",
      topic: "user:person:notifications",
      expiresAt: new Date(Date.now() + 900_000).toISOString(),
    });

    const createBroadcastChannel = vi.fn(() => {
      broadcastChannelInstance = {
        onmessage: null,
        postMessage: (data: unknown) => postedBroadcastMessages.push(data),
        close: vi.fn(),
      };
      return broadcastChannelInstance as unknown as BroadcastChannel;
    });

    render(
      <AppShellDataContext.Provider value={shellData}>
        <AppShellNavigationHost
          onUnreadCountChange={vi.fn()}
          realtimeDependencies={{
            createBroadcastChannel,
            createRealtimeClient: createRealtimeClient as never,
            fetchToken,
          }}
          realtimeEnabled
        />
      </AppShellDataContext.Provider>,
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(createRealtimeClient).toHaveBeenCalledTimes(1);
    expect(setAuthMock).toHaveBeenCalledWith("jwt_1");

    // No 60s polling while realtime socket is active.
    vi.advanceTimersByTime(60_000);
    expect(routerState.fetcherLoad).not.toHaveBeenCalled();

    // Incoming Supabase broadcast refreshes unread count and relays to BroadcastChannel.
    act(() => {
      broadcastListener?.({
        payload: { kind: "created", type: "question_received" },
      });
    });
    expect(routerState.fetcherLoad).toHaveBeenCalledTimes(1);
    expect(postedBroadcastMessages).toEqual([
      expect.objectContaining({
        signal: { kind: "created", type: "question_received" },
      }),
    ]);

    // Incoming BroadcastChannel sync from another tab triggers unread count refresh.
    act(() => {
      broadcastChannelInstance?.onmessage?.({
        data: { sourceTabId: "other_tab", signal: { kind: "sync" } },
      } as MessageEvent<unknown>);
    });
    expect(routerState.fetcherLoad).toHaveBeenCalledTimes(2);

    // Hidden for >30s disconnects socket; returning visible reconnects and refreshes unread count.
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "hidden",
    });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
      vi.advanceTimersByTime(30_000);
    });
    expect(disconnectMock).toHaveBeenCalledTimes(1);

    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "visible",
    });
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(createRealtimeClient).toHaveBeenCalledTimes(2);
    expect(routerState.fetcherLoad).toHaveBeenCalledTimes(3);

    // 3 consecutive channel errors fall back to 30s conditional polling.
    act(() => {
      subscribeCallback?.("CHANNEL_ERROR");
      subscribeCallback?.("CHANNEL_ERROR");
      subscribeCallback?.("TIMED_OUT");
    });

    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(routerState.fetcherLoad).toHaveBeenCalledTimes(4);
  });
});

const shellData = {
  profileHref: "/person",
  unreadNotificationCount: 1,
} satisfies AppShellData;

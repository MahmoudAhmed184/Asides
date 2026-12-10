import type {
  REALTIME_SUBSCRIBE_STATES,
  RealtimeChannel,
  RealtimeClient,
} from "@supabase/realtime-js";
import type { toast as sonnerToast } from "sonner";

import { toasterMountStore } from "~/components/shared/action-toast/action-toast";

export type NotificationRealtimeMode = "supabase" | "dev_sse" | "polling";
export type NotificationRealtimeSignalKind = "created" | "sync";
export type NotificationSignalType =
  | "question_received"
  | "question_answered"
  | "follow_up_asked"
  | "follow_up_answered"
  | "answer_liked"
  | "profile_followed";

export interface ClientNotificationSignal {
  kind: NotificationRealtimeSignalKind;
  type?: NotificationSignalType | undefined;
}

export interface NotificationRealtimeTokenResponse {
  url: string;
  anonKey: string;
  token: string;
  topic: string;
  expiresAt: string;
}

export interface NotificationRealtimeDependencies {
  createBroadcastChannel?: ((name: string) => BroadcastChannel) | undefined;
  createEventSource?: ((url: string) => EventSource) | undefined;
  createRealtimeClient?:
    | ((
        url: string,
        options: {
          params: { apikey: string };
          accessToken: () => Promise<string | null>;
        },
      ) => RealtimeClient)
    | undefined;
  fetchToken?: (() => Promise<NotificationRealtimeTokenResponse>) | undefined;
}

export const NOTIFICATION_BROADCAST_CHANNEL_NAME = "asides:notifications";
export const REALTIME_TOKEN_ENDPOINT = "/api/notifications/realtime-token";
export const DEV_STREAM_ENDPOINT = "/api/notifications/dev-stream";
export const HIDDEN_DISCONNECT_DELAY_MILLISECONDS = 30_000;
export const FALLBACK_POLL_INTERVAL_MILLISECONDS = 30_000;
export const DEFAULT_POLL_INTERVAL_MILLISECONDS = 60_000;
export const MAX_CONSECUTIVE_REALTIME_FAILURES = 3;
const TOKEN_REFRESH_FRACTION = 0.8;
const MIN_TOKEN_REFRESH_MILLISECONDS = 30_000;
const REALTIME_TOAST_ID = "asides:realtime-notification";

const VALID_SIGNAL_TYPES = new Set<NotificationSignalType>([
  "question_received",
  "question_answered",
  "follow_up_asked",
  "follow_up_answered",
  "answer_liked",
  "profile_followed",
]);

const signalListeners = new Set<(signal: ClientNotificationSignal) => void>();
const localTabId = createTabId();

export function subscribeRealtimeNotificationSignals(
  listener: (signal: ClientNotificationSignal) => void,
) {
  signalListeners.add(listener);

  return () => {
    signalListeners.delete(listener);
  };
}

export function emitRealtimeNotificationSignal(
  signal: ClientNotificationSignal,
) {
  for (const listener of signalListeners) {
    listener(signal);
  }
}

export function broadcastNotificationSync(
  createBroadcastChannel = getDefaultBroadcastChannelFactory(),
) {
  const channel = createBroadcastChannel?.(NOTIFICATION_BROADCAST_CHANNEL_NAME);

  if (channel === undefined) {
    return;
  }

  try {
    channel.postMessage({
      sourceTabId: localTabId,
      signal: { kind: "sync" } satisfies ClientNotificationSignal,
    });
  } finally {
    channel.close();
  }
}

export function resolveRealtimeMode({
  realtimeDevStreamEnabled = false,
  realtimeEnabled = false,
}: {
  realtimeEnabled?: boolean | undefined;
  realtimeDevStreamEnabled?: boolean | undefined;
}): NotificationRealtimeMode {
  if (realtimeEnabled) {
    return "supabase";
  }

  if (realtimeDevStreamEnabled) {
    return "dev_sse";
  }

  return "polling";
}

export function parseClientNotificationSignal(
  raw: unknown,
): ClientNotificationSignal | undefined {
  if (typeof raw !== "object" || raw === null) {
    return undefined;
  }

  const candidate = raw as { kind?: unknown; type?: unknown };

  if (candidate.kind !== "created" && candidate.kind !== "sync") {
    return undefined;
  }

  if (candidate.type === undefined) {
    return { kind: candidate.kind };
  }

  if (
    typeof candidate.type === "string" &&
    VALID_SIGNAL_TYPES.has(candidate.type as NotificationSignalType)
  ) {
    return {
      kind: candidate.kind,
      type: candidate.type as NotificationSignalType,
    };
  }

  return { kind: candidate.kind };
}

export function getRealtimeToastConfig({
  pathname,
  signal,
}: {
  pathname: string;
  signal: ClientNotificationSignal;
}):
  | {
      href: string;
      message: string;
    }
  | undefined {
  if (signal.kind !== "created" || signal.type === undefined) {
    return undefined;
  }

  if (pathname === "/notifications") {
    return undefined;
  }

  const onInboxSurface =
    pathname === "/inbox" ||
    pathname === "/filtered" ||
    pathname === "/drafts";

  switch (signal.type) {
    case "question_received":
      return onInboxSurface
        ? undefined
        : { message: "New question in your inbox", href: "/inbox" };
    case "follow_up_asked":
      return onInboxSurface
        ? undefined
        : { message: "New follow-up in your inbox", href: "/inbox" };
    case "question_answered":
      return { message: "Your question was answered", href: "/notifications" };
    case "follow_up_answered":
      return { message: "A follow-up was answered", href: "/notifications" };
    case "answer_liked":
    case "profile_followed":
      return undefined;
  }
}

export function showRealtimeNotificationToast({
  onNavigate,
  pathname,
  signal,
}: {
  pathname: string;
  signal: ClientNotificationSignal;
  onNavigate: (href: string) => void;
}) {
  if (
    typeof document !== "undefined" &&
    document.visibilityState !== "visible"
  ) {
    return;
  }

  const toastConfig = getRealtimeToastConfig({ pathname, signal });

  if (toastConfig === undefined) {
    return;
  }

  toasterMountStore.request();

  void Promise.all([import("sonner"), toasterMountStore.whenReady()]).then(
    ([{ toast }]) => {
      renderRealtimeToast(toast, toastConfig, onNavigate);
    },
  );
}

export function startNotificationRealtimeController({
  dependencies = {},
  mode,
  onFallbackChange,
  onSignal,
}: {
  mode: NotificationRealtimeMode;
  onSignal: (
    signal: ClientNotificationSignal,
    meta: { fromBroadcastChannel: boolean },
  ) => void;
  onFallbackChange?: ((usingPollingFallback: boolean) => void) | undefined;
  dependencies?: NotificationRealtimeDependencies | undefined;
}): () => void {
  if (typeof window === "undefined") {
    return () => undefined;
  }

  let disposed = false;
  let activeTransportCleanup: (() => void) | undefined;
  let hiddenDisconnectTimer: number | undefined;
  let consecutiveFailures = 0;
  let pollingFallbackActive = mode === "polling";
  let wasDisconnectedWhileHidden = false;

  const broadcastFactory =
    dependencies.createBroadcastChannel ?? getDefaultBroadcastChannelFactory();
  const broadcastChannel = broadcastFactory?.(
    NOTIFICATION_BROADCAST_CHANNEL_NAME,
  );

  if (broadcastChannel !== undefined) {
    broadcastChannel.onmessage = (event: MessageEvent<unknown>) => {
      if (disposed || typeof event.data !== "object" || event.data === null) {
        return;
      }

      const data = event.data as { sourceTabId?: unknown; signal?: unknown };

      if (data.sourceTabId === localTabId) {
        return;
      }

      const signal = parseClientNotificationSignal(data.signal);

      if (signal !== undefined) {
        emitRealtimeNotificationSignal(signal);
        onSignal(signal, { fromBroadcastChannel: true });
      }
    };
  }

  const deliverRemoteSignal = (signal: ClientNotificationSignal) => {
    if (disposed) {
      return;
    }

    emitRealtimeNotificationSignal(signal);
    onSignal(signal, { fromBroadcastChannel: false });

    try {
      broadcastChannel?.postMessage({
        sourceTabId: localTabId,
        signal,
      });
    } catch {
      // Ignore BroadcastChannel postMessage failures when closing.
    }
  };

  const disconnectTransport = () => {
    activeTransportCleanup?.();
    activeTransportCleanup = undefined;
  };

  const enterPollingFallback = () => {
    if (pollingFallbackActive) {
      return;
    }

    pollingFallbackActive = true;
    disconnectTransport();
    onFallbackChange?.(true);
  };

  const handleTransportSuccess = () => {
    consecutiveFailures = 0;
  };

  const handleTransportFailure = () => {
    if (disposed || pollingFallbackActive) {
      return;
    }

    consecutiveFailures += 1;

    if (consecutiveFailures >= MAX_CONSECUTIVE_REALTIME_FAILURES) {
      enterPollingFallback();
    }
  };

  const connectTransport = () => {
    if (
      disposed ||
      pollingFallbackActive ||
      activeTransportCleanup !== undefined ||
      document.visibilityState !== "visible" ||
      !navigator.onLine
    ) {
      return;
    }

    if (mode === "supabase") {
      activeTransportCleanup = connectSupabaseRealtime({
        dependencies,
        onFailure: handleTransportFailure,
        onSignal: deliverRemoteSignal,
        onSubscribed: handleTransportSuccess,
      });
      return;
    }

    if (mode === "dev_sse") {
      activeTransportCleanup = connectDevStream({
        dependencies,
        onFailure: handleTransportFailure,
        onOpen: handleTransportSuccess,
        onSignal: deliverRemoteSignal,
      });
    }
  };

  const clearHiddenTimer = () => {
    if (hiddenDisconnectTimer !== undefined) {
      window.clearTimeout(hiddenDisconnectTimer);
      hiddenDisconnectTimer = undefined;
    }
  };

  const handleVisibilityChange = () => {
    if (disposed) {
      return;
    }

    if (document.visibilityState === "hidden") {
      if (activeTransportCleanup !== undefined && hiddenDisconnectTimer === undefined) {
        hiddenDisconnectTimer = window.setTimeout(() => {
          hiddenDisconnectTimer = undefined;
          if (!disposed && document.visibilityState === "hidden") {
            wasDisconnectedWhileHidden = true;
            disconnectTransport();
          }
        }, HIDDEN_DISCONNECT_DELAY_MILLISECONDS);
      }
      return;
    }

    clearHiddenTimer();

    if (wasDisconnectedWhileHidden || pollingFallbackActive) {
      wasDisconnectedWhileHidden = false;
      const syncSignal: ClientNotificationSignal = { kind: "sync" };
      emitRealtimeNotificationSignal(syncSignal);
      onSignal(syncSignal, { fromBroadcastChannel: false });
    }

    connectTransport();
  };

  const handleOnline = () => {
    if (disposed || document.visibilityState !== "visible") {
      return;
    }

    const syncSignal: ClientNotificationSignal = { kind: "sync" };
    emitRealtimeNotificationSignal(syncSignal);
    onSignal(syncSignal, { fromBroadcastChannel: false });
    connectTransport();
  };

  document.addEventListener("visibilitychange", handleVisibilityChange);
  window.addEventListener("online", handleOnline);

  if (document.visibilityState === "visible") {
    connectTransport();
  } else {
    wasDisconnectedWhileHidden = true;
  }

  return () => {
    disposed = true;
    clearHiddenTimer();
    disconnectTransport();
    document.removeEventListener("visibilitychange", handleVisibilityChange);
    window.removeEventListener("online", handleOnline);
    broadcastChannel?.close();
  };
}

function connectSupabaseRealtime({
  dependencies,
  onFailure,
  onSignal,
  onSubscribed,
}: {
  dependencies: NotificationRealtimeDependencies;
  onSignal: (signal: ClientNotificationSignal) => void;
  onSubscribed: () => void;
  onFailure: () => void;
}): () => void {
  let closed = false;
  const isClosed = () => closed;
  let client: RealtimeClient | undefined;
  let channel: RealtimeChannel | undefined;
  let refreshTimer: number | undefined;
  let cachedToken:
    | {
        expiresAtMs: number;
        refreshAtMs: number;
        token: string;
      }
    | undefined;
  let inFlightTokenFetch:
    | Promise<NotificationRealtimeTokenResponse>
    | undefined;

  const fetchToken = dependencies.fetchToken ?? fetchRealtimeTokenFromApi;

  const loadTokenPayload = async () => {
    inFlightTokenFetch ??= fetchToken().finally(() => {
      inFlightTokenFetch = undefined;
    });
    return inFlightTokenFetch;
  };

  const scheduleTokenRefresh = (expiresAtMs: number) => {
    if (refreshTimer !== undefined) {
      window.clearTimeout(refreshTimer);
      refreshTimer = undefined;
    }

    const ttlMs = Math.max(MIN_TOKEN_REFRESH_MILLISECONDS, expiresAtMs - Date.now());
    const refreshDelayMs = Math.max(
      MIN_TOKEN_REFRESH_MILLISECONDS,
      Math.floor(ttlMs * TOKEN_REFRESH_FRACTION),
    );

    refreshTimer = window.setTimeout(() => {
      if (closed) {
        return;
      }

      void loadTokenPayload()
        .then((nextPayload) => {
          if (closed) {
            return;
          }

          const nextExpiresAtMs = Date.parse(nextPayload.expiresAt);
          cachedToken = {
            token: nextPayload.token,
            expiresAtMs: nextExpiresAtMs,
            refreshAtMs: computeTokenRefreshAtMs(nextExpiresAtMs),
          };
          scheduleTokenRefresh(nextExpiresAtMs);
          void client?.setAuth(nextPayload.token);
        })
        .catch(() => {
          onFailure();
        });
    }, refreshDelayMs);
  };

  const getAccessToken = async (): Promise<string | null> => {
    if (
      cachedToken !== undefined &&
      Date.now() < cachedToken.refreshAtMs
    ) {
      return cachedToken.token;
    }

    const payload = await loadTokenPayload();
    const expiresAtMs = Date.parse(payload.expiresAt);
    cachedToken = {
      token: payload.token,
      expiresAtMs,
      refreshAtMs: computeTokenRefreshAtMs(expiresAtMs),
    };
    scheduleTokenRefresh(expiresAtMs);
    return payload.token;
  };

  void (async () => {
    try {
      const [tokenPayload, realtimeModule] = await Promise.all([
        loadTokenPayload(),
        dependencies.createRealtimeClient === undefined
          ? import("@supabase/realtime-js")
          : Promise.resolve(undefined),
      ]);

      if (isClosed()) {
        return;
      }

      const expiresAtMs = Date.parse(tokenPayload.expiresAt);
      cachedToken = {
        token: tokenPayload.token,
        expiresAtMs,
        refreshAtMs: computeTokenRefreshAtMs(expiresAtMs),
      };
      scheduleTokenRefresh(expiresAtMs);

      if (dependencies.createRealtimeClient !== undefined) {
        client = dependencies.createRealtimeClient(tokenPayload.url, {
          params: { apikey: tokenPayload.anonKey },
          accessToken: getAccessToken,
        });
      } else {
        if (realtimeModule === undefined) {
          throw new Error("Realtime client module failed to load");
        }
        const ClientConstructor = realtimeModule.RealtimeClient;
        client = new ClientConstructor(tokenPayload.url, {
          params: { apikey: tokenPayload.anonKey },
          accessToken: getAccessToken,
        });
      }

      await client.setAuth(tokenPayload.token);

      if (isClosed()) {
        await client.disconnect();
        return;
      }

      channel = client.channel(tokenPayload.topic, {
        config: { private: true },
      });

      channel
        .on("broadcast", { event: "notification" }, (message) => {
          const payload: unknown =
            "payload" in message ? message.payload : message;
          const signal = parseClientNotificationSignal(payload);

          if (signal !== undefined) {
            onSignal(signal);
          }
        })
        .subscribe((status: `${REALTIME_SUBSCRIBE_STATES}`) => {
          if (isClosed()) {
            return;
          }

          if (status === "SUBSCRIBED") {
            onSubscribed();
            return;
          }

          if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
            onFailure();
          }
        });
    } catch {
      if (!isClosed()) {
        onFailure();
      }
    }
  })();

  return () => {
    closed = true;

    if (refreshTimer !== undefined) {
      window.clearTimeout(refreshTimer);
      refreshTimer = undefined;
    }

    if (channel !== undefined && client !== undefined) {
      void client.removeChannel(channel);
    }

    if (client !== undefined) {
      void client.disconnect();
    }
  };
}

function connectDevStream({
  dependencies,
  onFailure,
  onOpen,
  onSignal,
}: {
  dependencies: NotificationRealtimeDependencies;
  onSignal: (signal: ClientNotificationSignal) => void;
  onOpen: () => void;
  onFailure: () => void;
}): () => void {
  const createEventSource =
    dependencies.createEventSource ??
    ((url: string) =>
      typeof EventSource === "function" ? new EventSource(url) : undefined);
  const eventSource = createEventSource(DEV_STREAM_ENDPOINT);

  if (eventSource === undefined) {
    onFailure();
    return () => undefined;
  }

  const handleNotification = (event: MessageEvent<string>) => {
    try {
      const parsed = JSON.parse(event.data) as unknown;
      const signal = parseClientNotificationSignal(parsed);

      if (signal !== undefined) {
        onSignal(signal);
      }
    } catch {
      // Ignore malformed dev stream frames.
    }
  };

  eventSource.addEventListener("open", onOpen);
  eventSource.addEventListener("error", onFailure);
  eventSource.addEventListener(
    "notification",
    handleNotification as EventListener,
  );

  return () => {
    eventSource.removeEventListener("open", onOpen);
    eventSource.removeEventListener("error", onFailure);
    eventSource.removeEventListener(
      "notification",
      handleNotification as EventListener,
    );
    eventSource.close();
  };
}

async function fetchRealtimeTokenFromApi(): Promise<NotificationRealtimeTokenResponse> {
  const response = await fetch(REALTIME_TOKEN_ENDPOINT, {
    credentials: "same-origin",
  });

  if (!response.ok || response.redirected) {
    throw new Error(`Realtime token request failed (${String(response.status)})`);
  }

  const payload = (await response.json()) as Partial<NotificationRealtimeTokenResponse>;

  if (
    typeof payload.url !== "string" ||
    typeof payload.anonKey !== "string" ||
    typeof payload.token !== "string" ||
    typeof payload.topic !== "string" ||
    typeof payload.expiresAt !== "string"
  ) {
    throw new Error("Invalid realtime token response");
  }

  return payload as NotificationRealtimeTokenResponse;
}

function computeTokenRefreshAtMs(expiresAtMs: number) {
  const nowMs = Date.now();
  const ttlMs = Math.max(MIN_TOKEN_REFRESH_MILLISECONDS, expiresAtMs - nowMs);

  return nowMs + Math.floor(ttlMs * TOKEN_REFRESH_FRACTION);
}

function renderRealtimeToast(
  toast: typeof sonnerToast,
  config: { href: string; message: string },
  onNavigate: (href: string) => void,
) {
  toast.info(config.message, {
    id: REALTIME_TOAST_ID,
    duration: 4500,
    action: {
      label: "View",
      onClick: () => {
        onNavigate(config.href);
      },
    },
  });
}

function getDefaultBroadcastChannelFactory():
  | ((name: string) => BroadcastChannel)
  | undefined {
  if (typeof BroadcastChannel !== "function") {
    return undefined;
  }

  return (name: string) => new BroadcastChannel(name);
}

function createTabId() {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }

  return `tab_${Math.random().toString(36).slice(2)}`;
}

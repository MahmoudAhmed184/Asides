import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  PUSH_SERVICE_WORKER_PATH,
  PUSH_SUBSCRIPTION_ENDPOINT,
  disableBrowserPushNotifications,
  enableBrowserPushNotifications,
  getBrowserPushStatus,
  getPushBrowserSupport,
  isIosNonStandaloneBrowser,
  urlBase64ToUint8Array,
} from "~/features/notifications/push-client";

describe("push-client", () => {
  const originalUserAgent = navigator.userAgent;
  const originalMaxTouchPoints = navigator.maxTouchPoints;
  const originalNotification = globalThis.Notification;
  const originalPushManager = (globalThis as { PushManager?: unknown }).PushManager;
  const originalServiceWorker = navigator.serviceWorker;
  const originalMatchMediaDescriptor = Object.getOwnPropertyDescriptor(
    window,
    "matchMedia",
  );

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    Object.defineProperty(navigator, "userAgent", {
      value: originalUserAgent,
      configurable: true,
    });
    Object.defineProperty(navigator, "maxTouchPoints", {
      value: originalMaxTouchPoints,
      configurable: true,
    });
    Object.defineProperty(navigator, "standalone", {
      value: undefined,
      configurable: true,
    });
    Object.defineProperty(navigator, "serviceWorker", {
      value: originalServiceWorker,
      configurable: true,
    });
    Object.defineProperty(globalThis, "Notification", {
      value: originalNotification,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, "PushManager", {
      value: originalPushManager,
      configurable: true,
      writable: true,
    });
    if (originalMatchMediaDescriptor === undefined) {
      delete (window as { matchMedia?: unknown }).matchMedia;
    } else {
      Object.defineProperty(window, "matchMedia", originalMatchMediaDescriptor);
    }
  });

  it("detects iOS Safari outside standalone mode as requiring Home Screen install", () => {
    Object.defineProperty(navigator, "userAgent", {
      value:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_4 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1",
      configurable: true,
    });
    Object.defineProperty(navigator, "standalone", {
      value: false,
      configurable: true,
    });
    Object.defineProperty(window, "matchMedia", {
      value: vi.fn().mockReturnValue({ matches: false }),
      configurable: true,
      writable: true,
    });

    expect(isIosNonStandaloneBrowser()).toBe(true);
    expect(getPushBrowserSupport()).toBe("ios_install_required");

    Object.defineProperty(navigator, "standalone", {
      value: true,
      configurable: true,
    });
    expect(isIosNonStandaloneBrowser()).toBe(false);
  });

  it("converts base64url VAPID public keys to Uint8Array", () => {
    const bytes = urlBase64ToUint8Array("AQID_w");
    expect(Array.from(bytes)).toEqual([1, 2, 3, 255]);
  });

  it("does not trigger permission prompts when reading browser push status", async () => {
    const endpoint = "https://fcm.googleapis.com/fcm/send/sub_1";
    const endpointHash = createHash("sha256").update(endpoint).digest("hex");
    const requestPermission = vi.fn();

    installBrowserPushMocks({
      endpoint,
      permission: "granted",
      requestPermission,
    });

    const status = await getBrowserPushStatus({
      registeredEndpointHashes: [endpointHash],
    });

    expect(requestPermission).not.toHaveBeenCalled();
    expect(status).toEqual({
      support: "supported",
      permission: "granted",
      hasBrowserSubscription: true,
      isRegisteredForAccount: true,
    });
  });

  it("requests permission, registers /sw.js, subscribes, and posts subscription on opt-in", async () => {
    const endpoint = "https://fcm.googleapis.com/fcm/send/sub_new";
    const requestPermission = vi.fn().mockResolvedValue("granted");
    const { register, subscribe } = installBrowserPushMocks({
      endpoint: undefined,
      subscribeEndpoint: endpoint,
      permission: "default",
      requestPermission,
    });
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({
        ok: true,
        id: "sub_db_1",
        userAgentLabel: "Chrome on Linux",
      }),
    );

    const result = await enableBrowserPushNotifications({
      fetchImpl,
      vapidPublicKey: Buffer.alloc(65, 4).toString("base64url"),
    });

    expect(requestPermission).toHaveBeenCalledTimes(1);
    expect(register).toHaveBeenCalledWith(PUSH_SERVICE_WORKER_PATH, {
      scope: "/",
    });
    expect(subscribe).toHaveBeenCalledTimes(1);
    expect(fetchImpl).toHaveBeenCalledWith(
      PUSH_SUBSCRIPTION_ENDPOINT,
      expect.objectContaining({
        method: "POST",
        credentials: "same-origin",
      }),
    );
    expect(result).toEqual({
      status: "enabled",
      id: "sub_db_1",
      userAgentLabel: "Chrome on Linux",
      endpointHash: createHash("sha256").update(endpoint).digest("hex"),
    });
  });

  it("returns permission_denied without subscribing when user denies permission", async () => {
    const requestPermission = vi.fn().mockResolvedValue("denied");
    const { register } = installBrowserPushMocks({
      endpoint: undefined,
      permission: "default",
      requestPermission,
    });
    const fetchImpl = vi.fn<typeof fetch>();

    const result = await enableBrowserPushNotifications({
      fetchImpl,
      vapidPublicKey: Buffer.alloc(65, 4).toString("base64url"),
    });

    expect(result).toEqual({ status: "permission_denied" });
    expect(register).not.toHaveBeenCalled();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("deletes server subscription and unsubscribes locally on opt-out", async () => {
    const endpoint = "https://fcm.googleapis.com/fcm/send/sub_rm";
    const { unsubscribe } = installBrowserPushMocks({
      endpoint,
      permission: "granted",
    });
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ ok: true, deleted: true }));

    const result = await disableBrowserPushNotifications({ fetchImpl });

    expect(result).toEqual({ status: "disabled" });
    expect(fetchImpl).toHaveBeenCalledWith(
      PUSH_SUBSCRIPTION_ENDPOINT,
      expect.objectContaining({
        method: "DELETE",
        body: JSON.stringify({ endpoint }),
      }),
    );
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });
});

function installBrowserPushMocks({
  endpoint,
  permission,
  requestPermission = vi.fn().mockResolvedValue(permission),
  subscribeEndpoint = "https://fcm.googleapis.com/fcm/send/sub_created",
}: {
  endpoint: string | undefined;
  permission: NotificationPermission;
  requestPermission?: ReturnType<typeof vi.fn>;
  subscribeEndpoint?: string;
}) {
  const unsubscribe = vi.fn().mockResolvedValue(true);
  const makeSubscription = (targetEndpoint: string) => ({
    endpoint: targetEndpoint,
    unsubscribe,
    toJSON: () => ({
      endpoint: targetEndpoint,
      keys: {
        p256dh: Buffer.alloc(65, 4).toString("base64url"),
        auth: Buffer.alloc(16, 2).toString("base64url"),
      },
    }),
  });

  const existingSubscription =
    endpoint === undefined ? null : makeSubscription(endpoint);
  const getSubscription = vi.fn().mockResolvedValue(existingSubscription);
  const subscribe = vi
    .fn()
    .mockResolvedValue(makeSubscription(subscribeEndpoint));
  const registration = {
    pushManager: {
      getSubscription,
      subscribe,
    },
  };
  const register = vi.fn().mockResolvedValue(registration);
  const getRegistration = vi.fn().mockResolvedValue(registration);

  Object.defineProperty(globalThis, "Notification", {
    value: {
      permission,
      requestPermission,
    },
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, "PushManager", {
    value: vi.fn(),
    configurable: true,
    writable: true,
  });
  Object.defineProperty(navigator, "serviceWorker", {
    value: {
      register,
      getRegistration,
      ready: Promise.resolve(registration),
    },
    configurable: true,
  });

  return { register, subscribe, unsubscribe };
}

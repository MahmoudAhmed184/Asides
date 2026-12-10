import { toasterMountStore } from "~/components/shared/action-toast/action-toast";

export type PushBrowserSupport =
  | "supported"
  | "ios_install_required"
  | "unsupported";

export interface BrowserPushStatus {
  support: PushBrowserSupport;
  permission: NotificationPermission | "unsupported";
  hasBrowserSubscription: boolean;
  isRegisteredForAccount: boolean;
}

export type EnableBrowserPushResult =
  | {
      status: "enabled";
      id: string;
      userAgentLabel: string;
      endpointHash: string;
    }
  | {
      status: "permission_denied" | "permission_dismissed" | "unsupported";
    }
  | {
      status: "error";
      message: string;
    };

export type DisableBrowserPushResult =
  | {
      status: "disabled";
    }
  | {
      status: "error";
      message: string;
    };

export const PUSH_SUBSCRIPTION_ENDPOINT =
  "/api/notifications/push-subscription";
export const PUSH_SERVICE_WORKER_PATH = "/sw.js";
export const PUSH_BANNER_DISMISSED_STORAGE_KEY =
  "asides:push-banner-dismissed";

export function isIosNonStandaloneBrowser(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return false;
  }

  const userAgent = navigator.userAgent;
  const isIosDevice =
    /iPhone|iPad|iPod/i.test(userAgent) ||
    (/Macintosh/i.test(userAgent) && navigator.maxTouchPoints > 1);

  if (!isIosDevice) {
    return false;
  }

  const standaloneNavigator = navigator as Navigator & {
    standalone?: boolean;
  };
  const isStandalone =
    standaloneNavigator.standalone === true ||
    (typeof window.matchMedia === "function" &&
      window.matchMedia("(display-mode: standalone)").matches);

  return !isStandalone;
}

export function getPushBrowserSupport(): PushBrowserSupport {
  if (isIosNonStandaloneBrowser()) {
    return "ios_install_required";
  }

  if (
    typeof window === "undefined" ||
    typeof navigator === "undefined" ||
    !("serviceWorker" in navigator) ||
    !("PushManager" in window) ||
    !("Notification" in window)
  ) {
    return "unsupported";
  }

  return "supported";
}

export function urlBase64ToUint8Array(
  base64Url: string,
): Uint8Array<ArrayBuffer> {
  const paddingLength = (4 - (base64Url.length % 4)) % 4;
  const base64 = `${base64Url.replaceAll("-", "+").replaceAll("_", "/")}${"=".repeat(paddingLength)}`;
  const binary = window.atob(base64);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);

  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }

  return bytes;
}

export async function hashPushEndpointClient(endpoint: string): Promise<string> {
  const encoded = new TextEncoder().encode(endpoint);
  const digest = await window.crypto.subtle.digest("SHA-256", encoded);

  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

export async function getBrowserPushStatus({
  registeredEndpointHashes,
}: {
  registeredEndpointHashes: readonly string[];
}): Promise<BrowserPushStatus> {
  const support = getPushBrowserSupport();

  if (support !== "supported") {
    return {
      support,
      permission: "unsupported",
      hasBrowserSubscription: false,
      isRegisteredForAccount: false,
    };
  }

  const permission = Notification.permission;

  try {
    const registration = await navigator.serviceWorker.getRegistration("/");
    const subscription = await registration?.pushManager.getSubscription();

    if (subscription === undefined || subscription === null) {
      return {
        support,
        permission,
        hasBrowserSubscription: false,
        isRegisteredForAccount: false,
      };
    }

    const endpointHash = await hashPushEndpointClient(subscription.endpoint);

    return {
      support,
      permission,
      hasBrowserSubscription: true,
      isRegisteredForAccount: registeredEndpointHashes.includes(endpointHash),
    };
  } catch {
    return {
      support,
      permission,
      hasBrowserSubscription: false,
      isRegisteredForAccount: false,
    };
  }
}

export async function enableBrowserPushNotifications({
  fetchImpl = fetch,
  vapidPublicKey,
}: {
  vapidPublicKey: string;
  fetchImpl?: typeof fetch;
}): Promise<EnableBrowserPushResult> {
  if (getPushBrowserSupport() !== "supported") {
    return { status: "unsupported" };
  }

  const permission = await Notification.requestPermission();

  if (permission === "denied") {
    return { status: "permission_denied" };
  }

  if (permission !== "granted") {
    return { status: "permission_dismissed" };
  }

  try {
    await navigator.serviceWorker.register(PUSH_SERVICE_WORKER_PATH, {
      scope: "/",
    });
    const readyRegistration = await navigator.serviceWorker.ready;
    let subscription = await readyRegistration.pushManager.getSubscription();

    subscription ??= await readyRegistration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
    });

    const json = subscription.toJSON();
    const endpoint = json.endpoint ?? subscription.endpoint;
    const p256dh = json.keys?.p256dh;
    const auth = json.keys?.auth;

    if (
      typeof endpoint !== "string" ||
      typeof p256dh !== "string" ||
      typeof auth !== "string"
    ) {
      return {
        status: "error",
        message: "Browser returned an incomplete push subscription.",
      };
    }

    const response = await fetchImpl(PUSH_SUBSCRIPTION_ENDPOINT, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        endpoint,
        keys: { p256dh, auth },
      }),
    });

    const payload = (await parseJsonSafe(response)) as {
      error?: unknown;
      id?: unknown;
      userAgentLabel?: unknown;
    } | null;

    if (!response.ok) {
      return {
        status: "error",
        message:
          typeof payload?.error === "string"
            ? payload.error
            : "Could not save push subscription.",
      };
    }

    const endpointHash = await hashPushEndpointClient(endpoint);

    return {
      status: "enabled",
      id: typeof payload?.id === "string" ? payload.id : "",
      userAgentLabel:
        typeof payload?.userAgentLabel === "string"
          ? payload.userAgentLabel
          : "Browser",
      endpointHash,
    };
  } catch {
    return {
      status: "error",
      message: "Push notifications could not be enabled on this browser.",
    };
  }
}

export async function disableBrowserPushNotifications({
  fetchImpl = fetch,
}: {
  fetchImpl?: typeof fetch;
} = {}): Promise<DisableBrowserPushResult> {
  if (
    typeof navigator === "undefined" ||
    !("serviceWorker" in navigator)
  ) {
    return { status: "disabled" };
  }

  try {
    const registration = await navigator.serviceWorker.getRegistration("/");
    const subscription = await registration?.pushManager.getSubscription();

    if (subscription === undefined || subscription === null) {
      return { status: "disabled" };
    }

    const response = await fetchImpl(PUSH_SUBSCRIPTION_ENDPOINT, {
      method: "DELETE",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ endpoint: subscription.endpoint }),
    });

    if (!response.ok) {
      const payload = (await parseJsonSafe(response)) as { error?: unknown } | null;
      return {
        status: "error",
        message:
          typeof payload?.error === "string"
            ? payload.error
            : "Could not disable push notifications.",
      };
    }

    await subscription.unsubscribe().catch(() => false);
    return { status: "disabled" };
  } catch {
    return {
      status: "error",
      message: "Could not disable push notifications on this browser.",
    };
  }
}

async function parseJsonSafe(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

export function showPushClientToast(
  tone: "error" | "info" | "success",
  message: string,
) {
  toasterMountStore.request();

  void Promise.all([import("sonner"), toasterMountStore.whenReady()]).then(
    ([{ toast }]) => {
      if (tone === "success") {
        toast.success(message);
      } else if (tone === "info") {
        toast.info(message);
      } else {
        toast.error(message);
      }
    },
  );
}

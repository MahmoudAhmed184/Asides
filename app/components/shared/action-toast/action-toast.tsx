import { useEffect } from "react";
import type { ExternalToast, toast as sonnerToast } from "sonner";

export type ActionToastTone = "error" | "info" | "success" | "warning";

const TOASTER_MOUNT_EVENT = "askora:toaster-mount";
const TOASTER_MOUNT_KEY = Symbol.for("askora.toasterMountRequested");
const TOASTER_HOST_MOUNTED_KEY = Symbol.for("askora.toasterHostMounted");
const TOASTER_READY_EVENT = "askora:toaster-ready";
const TOASTER_READY_KEY = Symbol.for("askora.toasterReady");

function getToasterMountGlobal() {
  return globalThis as Record<symbol, boolean | undefined>;
}

function waitForToasterReady(): Promise<void> {
  if (typeof window === "undefined") {
    return Promise.resolve();
  }

  const globals = getToasterMountGlobal();

  if (
    globals[TOASTER_READY_KEY] === true ||
    globals[TOASTER_HOST_MOUNTED_KEY] !== true
  ) {
    return Promise.resolve();
  }

  return new Promise((resolve) => {
    const onReady = () => {
      window.removeEventListener(TOASTER_READY_EVENT, onReady);
      resolve();
    };
    window.addEventListener(TOASTER_READY_EVENT, onReady, { once: true });
  });
}

let toasterRequested = false;
const toasterListeners = new Set<() => void>();

// eslint-disable-next-line react-refresh/only-export-components -- Co-located pub-sub store lets callers mount the lazy Toaster on demand.
export const toasterMountStore = {
  getSnapshot: () => toasterRequested,
  request: () => {
    if (toasterRequested) {
      return;
    }

    toasterRequested = true;
    getToasterMountGlobal()[TOASTER_MOUNT_KEY] = true;

    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event(TOASTER_MOUNT_EVENT));
    }

    for (const listener of toasterListeners) {
      listener();
    }
  },
  resetForTesting: () => {
    toasterRequested = false;
    getToasterMountGlobal()[TOASTER_MOUNT_KEY] = false;
  },
  subscribe: (listener: () => void) => {
    toasterListeners.add(listener);

    return () => {
      toasterListeners.delete(listener);
    };
  },
  whenReady: waitForToasterReady,
};

interface ActionToastProps {
  description?: string | undefined;
  message: string | undefined;
  tone: ActionToastTone;
  trigger?: unknown;
}

export function ActionToast({
  description,
  message,
  tone,
  trigger,
}: ActionToastProps) {
  useEffect(() => {
    if (message === undefined) {
      return;
    }

    let cancelled = false;
    toasterMountStore.request();

    void Promise.all([import("sonner"), waitForToasterReady()]).then(
      ([{ toast }]) => {
        if (!cancelled) {
          showToast(toast, tone, message, description);
        }
      },
    );

    return () => {
      cancelled = true;
    };
  }, [description, message, tone, trigger]);

  return null;
}

function showToast(
  toast: typeof sonnerToast,
  tone: ActionToastTone,
  message: string,
  description: string | undefined,
) {
  const options: ExternalToast = {
    id: getActionToastId({ description, message, tone }),
  };

  if (description !== undefined) {
    options.description = description;
  }

  if (tone === "success") {
    toast.success(message, options);
    return;
  }

  if (tone === "warning") {
    toast.warning(message, options);
    return;
  }

  if (tone === "info") {
    toast.info(message, options);
    return;
  }

  toast.error(message, options);
}

function getActionToastId({
  description,
  message,
  tone,
}: {
  description: string | undefined;
  message: string;
  tone: ActionToastTone;
}) {
  return `action-toast:${tone}:${message}:${description ?? ""}`;
}

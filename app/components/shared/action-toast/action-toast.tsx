import { useEffect } from "react";
import type { ExternalToast, toast as sonnerToast } from "sonner";

export type ActionToastTone = "error" | "info" | "success" | "warning";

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

    for (const listener of toasterListeners) {
      listener();
    }
  },
  resetForTesting: () => {
    toasterRequested = false;
  },
  subscribe: (listener: () => void) => {
    toasterListeners.add(listener);

    return () => {
      toasterListeners.delete(listener);
    };
  },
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

    void import("sonner").then(({ toast }) => {
      if (!cancelled) {
        showToast(toast, tone, message, description);
      }
    });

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

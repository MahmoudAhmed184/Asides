import { Bell, Smartphone, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useRevalidator } from "react-router";

import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "~/components/ui/alert/alert";
import { Button } from "~/components/ui/button/button";
import {
  PUSH_BANNER_DISMISSED_STORAGE_KEY,
  enableBrowserPushNotifications,
  getBrowserPushStatus,
  showPushClientToast,
  type BrowserPushStatus,
} from "~/features/notifications/push-client";
import { useHydrated } from "~/hooks/use-hydrated";

interface PushOptInBannerProps {
  webPushEnabled: boolean;
  vapidPublicKey: string | undefined;
  registeredEndpointHashes: readonly string[];
  pushClient?:
    | {
        getStatus: typeof getBrowserPushStatus;
        enable: typeof enableBrowserPushNotifications;
      }
    | undefined;
}

export function PushOptInBanner({
  pushClient = defaultPushClient,
  registeredEndpointHashes,
  vapidPublicKey,
  webPushEnabled,
}: PushOptInBannerProps) {
  const hydrated = useHydrated();
  const revalidator = useRevalidator();
  const [dismissedLocally, setDismissedLocally] = useState(false);
  const [browserStatus, setBrowserStatus] = useState<
    BrowserPushStatus | undefined
  >(undefined);
  const [pending, setPending] = useState(false);

  const dismissed =
    dismissedLocally || (hydrated && isBannerDismissedInStorage());
  const hashesKey = registeredEndpointHashes.join(",");

  useEffect(() => {
    if (!hydrated || !webPushEnabled || dismissed) {
      return;
    }

    let cancelled = false;
    const hashes = hashesKey.length === 0 ? [] : hashesKey.split(",");

    void pushClient
      .getStatus({ registeredEndpointHashes: hashes })
      .then((nextStatus) => {
        if (!cancelled) {
          setBrowserStatus(nextStatus);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [dismissed, hashesKey, hydrated, pushClient, webPushEnabled]);

  if (!hydrated || !webPushEnabled || dismissed || browserStatus === undefined) {
    return null;
  }

  const showIosPrompt =
    browserStatus.support === "ios_install_required" &&
    registeredEndpointHashes.length === 0;
  const showDesktopOrAndroidPrompt =
    browserStatus.support === "supported" &&
    browserStatus.permission === "default" &&
    !browserStatus.isRegisteredForAccount;

  if (!showIosPrompt && !showDesktopOrAndroidPrompt) {
    return null;
  }

  function handleDismiss() {
    setDismissedLocally(true);
    try {
      window.localStorage.setItem(PUSH_BANNER_DISMISSED_STORAGE_KEY, "1");
    } catch {
      // Ignore storage access errors.
    }
  }

  async function handleEnable() {
    if (pending || vapidPublicKey === undefined) {
      return;
    }

    setPending(true);

    try {
      const outcome = await pushClient.enable({ vapidPublicKey });

      if (outcome.status === "enabled") {
        setBrowserStatus({
          support: "supported",
          permission: "granted",
          hasBrowserSubscription: true,
          isRegisteredForAccount: true,
        });
        showPushClientToast("success", "Push notifications enabled on this device.");
        void revalidator.revalidate();
        return;
      }

      if (outcome.status === "permission_denied") {
        setBrowserStatus({
          support: "supported",
          permission: "denied",
          hasBrowserSubscription: false,
          isRegisteredForAccount: false,
        });
        showPushClientToast(
          "error",
          "Notification permission was blocked in your browser.",
        );
        return;
      }

      if (outcome.status === "error") {
        showPushClientToast("error", outcome.message);
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <Alert variant="info">
      {showIosPrompt ? (
        <Smartphone aria-hidden="true" />
      ) : (
        <Bell aria-hidden="true" />
      )}
      <div className="col-start-2 flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <AlertTitle>
            {showIosPrompt
              ? "Get lock-screen alerts on iPhone and iPad"
              : "Turn on push notifications"}
          </AlertTitle>
          <AlertDescription>
            {showIosPrompt
              ? "Tap Share, then Add to Home Screen, and open Asides from your Home Screen to receive off-tab alerts."
              : "Get alerted when new questions or answers arrive, even with Asides closed."}
          </AlertDescription>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {showDesktopOrAndroidPrompt ? (
            <Button
              disabled={pending}
              onClick={() => {
                void handleEnable();
              }}
              size="sm"
              type="button"
            >
              <Bell data-icon="inline-start" />
              {pending ? "Enabling…" : "Turn on"}
            </Button>
          ) : null}
          <Button asChild size="sm" variant="outline">
            <Link to="/settings/notifications">Settings</Link>
          </Button>
          <Button
            aria-label="Dismiss push notifications prompt"
            onClick={handleDismiss}
            size="icon"
            type="button"
            variant="ghost"
          >
            <X className="size-4" />
          </Button>
        </div>
      </div>
    </Alert>
  );
}

const defaultPushClient = {
  getStatus: getBrowserPushStatus,
  enable: enableBrowserPushNotifications,
};

function isBannerDismissedInStorage() {
  try {
    return (
      window.localStorage.getItem(PUSH_BANNER_DISMISSED_STORAGE_KEY) === "1"
    );
  } catch {
    return false;
  }
}

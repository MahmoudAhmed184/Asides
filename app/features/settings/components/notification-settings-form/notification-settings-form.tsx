import {
  Bell,
  BellOff,
  Save,
  SlidersHorizontal,
  Smartphone,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Form, useRevalidator } from "react-router";

import { ActionToast } from "~/components/shared/action-toast/action-toast";
import { PendingButton } from "~/components/shared/pending-button/pending-button";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "~/components/ui/alert/alert";
import { Badge } from "~/components/ui/badge/badge";
import { Button } from "~/components/ui/button/button";
import { FieldGroup } from "~/components/ui/field/field";
import {
  disableBrowserPushNotifications,
  enableBrowserPushNotifications,
  getBrowserPushStatus,
  showPushClientToast,
  type BrowserPushStatus,
} from "~/features/notifications/push-client";
import { SettingsSwitchField } from "~/features/settings/components/settings-switch-field";
import type {
  NotificationPushPreferences,
  NotificationSettingsSubmissionResult,
  NotificationSettingsViewData,
} from "~/features/settings/types/settings.types";
import { useHydrated } from "~/hooks/use-hydrated";
import { formatMediumDateTime } from "~/lib/date-format";

interface NotificationSettingsFormProps {
  disabled: boolean;
  pushClient?:
    | {
        getStatus: typeof getBrowserPushStatus;
        enable: typeof enableBrowserPushNotifications;
        disable: typeof disableBrowserPushNotifications;
      }
    | undefined;
  result: NotificationSettingsSubmissionResult | undefined;
  settings: NotificationSettingsViewData;
}

export function NotificationSettingsForm({
  disabled,
  pushClient = defaultPushClient,
  result,
  settings,
}: NotificationSettingsFormProps) {
  const hydrated = useHydrated();
  const revalidator = useRevalidator();
  const initialPreferences =
    result?.status === "invalid" || result?.status === "suspended"
      ? result.values
      : settings.preferences;
  const [preferences, setPreferences] =
    useState<NotificationPushPreferences>(initialPreferences);
  const [browserStatus, setBrowserStatus] = useState<
    BrowserPushStatus | undefined
  >(undefined);
  const [devicePending, setDevicePending] = useState(false);

  const registeredHashesKey = settings.subscriptions
    .map((subscription) => subscription.endpointHash)
    .join(",");

  useEffect(() => {
    if (!hydrated) {
      return;
    }

    let cancelled = false;
    const registeredEndpointHashes =
      registeredHashesKey.length === 0 ? [] : registeredHashesKey.split(",");

    void pushClient
      .getStatus({ registeredEndpointHashes })
      .then((nextStatus) => {
        if (!cancelled) {
          setBrowserStatus(nextStatus);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [hydrated, pushClient, registeredHashesKey]);

  const toastMessage = getNotificationSettingsToastMessage(result);
  const toastTone = isSuccessResult(result) ? "success" : "error";

  async function handleEnableDevicePush() {
    if (
      disabled ||
      devicePending ||
      !settings.webPushEnabled ||
      settings.vapidPublicKey === undefined
    ) {
      return;
    }

    setDevicePending(true);

    try {
      const outcome = await pushClient.enable({
        vapidPublicKey: settings.vapidPublicKey,
      });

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
          "Notification permission is blocked in your browser settings.",
        );
        return;
      }

      if (outcome.status === "permission_dismissed") {
        showPushClientToast(
          "info",
          "Notification prompt dismissed. You can enable alerts whenever you're ready.",
        );
        return;
      }

      if (outcome.status === "error") {
        showPushClientToast("error", outcome.message);
      }
    } finally {
      setDevicePending(false);
    }
  }

  async function handleDisableDevicePush() {
    if (disabled || devicePending) {
      return;
    }

    setDevicePending(true);

    try {
      const outcome = await pushClient.disable();

      if (outcome.status === "disabled") {
        setBrowserStatus((current) => ({
          support: current?.support ?? "supported",
          permission: current?.permission ?? "granted",
          hasBrowserSubscription: false,
          isRegisteredForAccount: false,
        }));
        showPushClientToast(
          "success",
          "Push notifications turned off on this device.",
        );
        void revalidator.revalidate();
        return;
      }

      showPushClientToast("error", outcome.message);
    } finally {
      setDevicePending(false);
    }
  }

  const deviceBadge = getDeviceStatusBadge({
    browserStatus,
    hydrated,
    webPushEnabled: settings.webPushEnabled,
  });
  const canEnableOnDevice =
    hydrated &&
    !disabled &&
    settings.webPushEnabled &&
    settings.vapidPublicKey !== undefined &&
    browserStatus?.support === "supported" &&
    browserStatus.permission !== "denied" &&
    !browserStatus.isRegisteredForAccount;
  const canDisableOnDevice =
    hydrated &&
    !disabled &&
    browserStatus?.support === "supported" &&
    browserStatus.isRegisteredForAccount;

  return (
    <div className="flex flex-col gap-6 p-4 text-card-foreground sm:gap-8 sm:p-6">
      <ActionToast
        message={toastMessage}
        tone={toastTone}
        trigger={result}
      />

      {disabled ? <LockedNotice /> : undefined}

      <section
        aria-labelledby="push-device-heading"
        className="flex flex-col gap-4"
      >
        <div className="flex items-start gap-3">
          <Bell
            aria-hidden="true"
            className="mt-1 size-4 shrink-0 text-muted-foreground"
          />
          <div>
            <h2 className="text-base font-semibold" id="push-device-heading">
              Push notifications on this device
            </h2>
            <p className="text-sm leading-6 text-muted-foreground">
              Receive lock-screen or desktop alerts even when Asides is closed.
              Alerts never include private question text or sender details.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-secondary p-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium">This browser</span>
            <Badge variant={deviceBadge.variant}>{deviceBadge.label}</Badge>
          </div>

          {canDisableOnDevice ? (
            <Button
              disabled={devicePending}
              onClick={() => {
                void handleDisableDevicePush();
              }}
              size="sm"
              type="button"
              variant="outline"
            >
              <BellOff data-icon="inline-start" />
              {devicePending ? "Turning off…" : "Turn off on this device"}
            </Button>
          ) : (
            <Button
              disabled={!canEnableOnDevice || devicePending}
              onClick={() => {
                void handleEnableDevicePush();
              }}
              size="sm"
              type="button"
            >
              <Bell data-icon="inline-start" />
              {devicePending ? "Enabling…" : "Enable push notifications"}
            </Button>
          )}
        </div>

        {!settings.webPushEnabled ? (
          <Alert variant="info">
            <Bell aria-hidden="true" />
            <AlertTitle>Push delivery unavailable on this server</AlertTitle>
            <AlertDescription>
              Browser push notifications require VAPID keys in this deployment.
              You can still configure your category preferences below.
            </AlertDescription>
          </Alert>
        ) : null}

        {hydrated && browserStatus?.support === "ios_install_required" ? (
          <Alert variant="info">
            <Smartphone aria-hidden="true" />
            <AlertTitle>Add Asides to your Home Screen</AlertTitle>
            <AlertDescription>
              On iPhone and iPad, tap Share and choose Add to Home Screen, then
              open Asides from your Home Screen to enable push notifications.
            </AlertDescription>
          </Alert>
        ) : null}

        {hydrated && browserStatus?.support === "unsupported" ? (
          <Alert variant="info">
            <BellOff aria-hidden="true" />
            <AlertTitle>Browser push unavailable</AlertTitle>
            <AlertDescription>
              This browser or in-app webview does not support Web Push
              notifications. In-app real-time updates still work automatically.
            </AlertDescription>
          </Alert>
        ) : null}

        {hydrated && browserStatus?.permission === "denied" ? (
          <Alert variant="warning">
            <TriangleAlert aria-hidden="true" />
            <AlertTitle>Notifications blocked in browser</AlertTitle>
            <AlertDescription>
              Notifications are blocked for this site in your browser settings.
              Allow notifications for Asides in site permissions, then reload this
              page.
            </AlertDescription>
          </Alert>
        ) : null}
      </section>

      <section
        aria-labelledby="push-categories-heading"
        className="flex flex-col gap-4 border-t pt-6 sm:pt-8"
      >
        <div className="flex items-start gap-3">
          <SlidersHorizontal
            aria-hidden="true"
            className="mt-1 size-4 shrink-0 text-muted-foreground"
          />
          <div>
            <h2
              className="text-base font-semibold"
              id="push-categories-heading"
            >
              Push notification categories
            </h2>
            <p className="text-sm leading-6 text-muted-foreground">
              Choose which activity sends push notifications to your connected
              devices.
            </p>
          </div>
        </div>

        <Form aria-label="Notification preferences" method="post">
          <input name="intent" type="hidden" value="save_preferences" />
          <FieldGroup className="gap-4">
            <fieldset className="contents" disabled={disabled}>
              <SettingsSwitchField
                checked={preferences.pushQuestionsEnabled}
                description="Alert me when someone sends a new question or follow-up to my inbox."
                disabled={disabled}
                label="Questions and follow-ups"
                name="pushQuestionsEnabled"
                onChange={(checked) => {
                  setPreferences((current) => ({
                    ...current,
                    pushQuestionsEnabled: checked,
                  }));
                }}
              />
              <SettingsSwitchField
                checked={preferences.pushAnswersEnabled}
                description="Alert me when a creator answers my question or a follow-up thread I joined."
                disabled={disabled}
                label="Answers to my questions"
                name="pushAnswersEnabled"
                onChange={(checked) => {
                  setPreferences((current) => ({
                    ...current,
                    pushAnswersEnabled: checked,
                  }));
                }}
              />
              <SettingsSwitchField
                checked={preferences.pushSocialEnabled}
                description="Alert me when someone likes one of my answers or follows my profile."
                disabled={disabled}
                label="Likes and new followers"
                name="pushSocialEnabled"
                onChange={(checked) => {
                  setPreferences((current) => ({
                    ...current,
                    pushSocialEnabled: checked,
                  }));
                }}
              />
            </fieldset>

            <PendingButton
              className="w-full sm:w-auto sm:self-start"
              disabled={disabled}
              pendingName="intent"
              pendingText="Saving preferences"
              pendingValue="save_preferences"
              type="submit"
            >
              <Save data-icon="inline-start" />
              Save preferences
            </PendingButton>
          </FieldGroup>
        </Form>
      </section>

      <section
        aria-labelledby="push-devices-heading"
        className="flex flex-col gap-4 border-t pt-6 sm:pt-8"
      >
        <div className="flex items-start gap-3">
          <Smartphone
            aria-hidden="true"
            className="mt-1 size-4 shrink-0 text-muted-foreground"
          />
          <div>
            <h2 className="text-base font-semibold" id="push-devices-heading">
              Connected devices
            </h2>
            <p className="text-sm leading-6 text-muted-foreground">
              Manage browsers registered to receive push alerts for your
              account (up to 10 devices).
            </p>
          </div>
        </div>

        {settings.subscriptions.length === 0 ? (
          <p className="rounded-xl border bg-secondary p-3 text-sm leading-6 text-muted-foreground">
            No push devices connected yet.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {settings.subscriptions.map((subscription) => (
              <li
                className="flex flex-col gap-3 rounded-xl border bg-secondary p-3 sm:flex-row sm:items-center sm:justify-between"
                key={subscription.id}
              >
                <div className="min-w-0">
                  <p className="break-words text-sm font-medium">
                    {subscription.userAgentLabel}
                  </p>
                  <p className="text-xs leading-5 text-muted-foreground">
                    Added{" "}
                    <time dateTime={subscription.createdAt}>
                      {formatMediumDateTime(subscription.createdAt)}
                    </time>
                    {subscription.lastUsedAt === null ? null : (
                      <>
                        {" · Last used "}
                        <time dateTime={subscription.lastUsedAt}>
                          {formatMediumDateTime(subscription.lastUsedAt)}
                        </time>
                      </>
                    )}
                  </p>
                </div>

                <Form method="post">
                  <input name="intent" type="hidden" value="remove_device" />
                  <input
                    name="subscriptionId"
                    type="hidden"
                    value={subscription.id}
                  />
                  <PendingButton
                    disabled={disabled}
                    pendingName="subscriptionId"
                    pendingText="Removing"
                    pendingValue={subscription.id}
                    size="sm"
                    type="submit"
                    variant="outline"
                  >
                    <Trash2 data-icon="inline-start" />
                    Remove
                  </PendingButton>
                </Form>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

const defaultPushClient = {
  getStatus: getBrowserPushStatus,
  enable: enableBrowserPushNotifications,
  disable: disableBrowserPushNotifications,
};

function getDeviceStatusBadge({
  browserStatus,
  hydrated,
  webPushEnabled,
}: {
  browserStatus: BrowserPushStatus | undefined;
  hydrated: boolean;
  webPushEnabled: boolean;
}): {
  label: string;
  variant: "default" | "outline" | "secondary";
} {
  if (!webPushEnabled) {
    return { label: "Server disabled", variant: "outline" };
  }

  if (!hydrated || browserStatus === undefined) {
    return { label: "Checking…", variant: "outline" };
  }

  if (browserStatus.support === "ios_install_required") {
    return { label: "Add to Home Screen required", variant: "outline" };
  }

  if (browserStatus.support === "unsupported") {
    return { label: "Not supported", variant: "outline" };
  }

  if (browserStatus.permission === "denied") {
    return { label: "Blocked in browser", variant: "outline" };
  }

  if (browserStatus.isRegisteredForAccount) {
    return { label: "Enabled", variant: "secondary" };
  }

  return { label: "Off", variant: "outline" };
}

function LockedNotice() {
  return (
    <div className="flex items-start gap-3 rounded-2xl border bg-secondary/70 px-4 py-3 text-sm leading-6 text-muted-foreground">
      <TriangleAlert
        aria-hidden="true"
        className="mt-0.5 size-4 shrink-0 text-destructive"
      />
      Notification settings are locked while this account is suspended.
    </div>
  );
}

function isSuccessResult(
  result: NotificationSettingsSubmissionResult | undefined,
) {
  return (
    result?.status === "preferences_saved" ||
    result?.status === "device_removed"
  );
}

function getNotificationSettingsToastMessage(
  result: NotificationSettingsSubmissionResult | undefined,
) {
  if (result === undefined) {
    return undefined;
  }

  switch (result.status) {
    case "preferences_saved":
      return "Notification preferences saved.";
    case "device_removed":
      return "Device removed from push notifications.";
    case "device_not_found":
    case "invalid":
    case "suspended":
      return result.formError;
  }
}

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it, vi } from "vitest";

import { NotificationSettingsForm } from "~/features/settings/components/notification-settings-form";
import type {
  NotificationSettingsSubmissionResult,
  NotificationSettingsViewData,
} from "~/features/settings/types/settings.types";

describe("NotificationSettingsForm", () => {
  it("renders browser status, category switches, and connected devices without requesting permission on load", async () => {
    const getStatus = vi.fn().mockResolvedValue({
      support: "supported",
      permission: "default",
      hasBrowserSubscription: false,
      isRegisteredForAccount: false,
    });
    const enable = vi.fn();

    const { container } = renderNotificationSettingsForm({
      pushClient: {
        getStatus,
        enable,
        disable: vi.fn(),
      },
    });

    await waitFor(() => {
      expect(screen.getByText("Off")).toBeInTheDocument();
    });
    expect(enable).not.toHaveBeenCalled();

    const form = container.querySelector(
      'form[aria-label="Notification preferences"]',
    );
    expect(form).not.toBeNull();
    expect(
      screen.getByRole("switch", { name: "Questions and follow-ups" }),
    ).toBeChecked();
    expect(
      screen.getByRole("switch", { name: "Answers to my questions" }),
    ).toBeChecked();
    expect(
      screen.getByRole("switch", { name: "Likes and new followers" }),
    ).not.toBeChecked();
    expect(screen.getByText("Chrome on Linux")).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("switch", { name: "Likes and new followers" }),
    );
    expect(new FormData(form as HTMLFormElement).get("pushSocialEnabled")).toBe(
      "true",
    );
  });

  it("shows iOS Add to Home Screen guidance when opened in mobile Safari non-standalone mode", async () => {
    renderNotificationSettingsForm({
      pushClient: {
        getStatus: vi.fn().mockResolvedValue({
          support: "ios_install_required",
          permission: "unsupported",
          hasBrowserSubscription: false,
          isRegisteredForAccount: false,
        }),
        enable: vi.fn(),
        disable: vi.fn(),
      },
    });

    await waitFor(() => {
      expect(
        screen.getByText("Add Asides to your Home Screen"),
      ).toBeInTheDocument();
    });
    expect(
      screen.getByRole("button", { name: /enable push notifications/i }),
    ).toBeDisabled();
  });

  it("enables and disables device push only on explicit button clicks", async () => {
    const enable = vi.fn().mockResolvedValue({
      status: "enabled",
      id: "sub_new",
      userAgentLabel: "Chrome on Linux",
      endpointHash: "hash_new",
    });
    const disable = vi.fn().mockResolvedValue({ status: "disabled" });

    renderNotificationSettingsForm({
      pushClient: {
        getStatus: vi.fn().mockResolvedValue({
          support: "supported",
          permission: "default",
          hasBrowserSubscription: false,
          isRegisteredForAccount: false,
        }),
        enable,
        disable,
      },
    });

    const enableButton = await screen.findByRole("button", {
      name: /enable push notifications/i,
    });
    await waitFor(() => {
      expect(enableButton).toBeEnabled();
    });

    fireEvent.click(enableButton);

    await waitFor(() => {
      expect(enable).toHaveBeenCalledWith({
        vapidPublicKey: "BTestVapidPublicKey",
      });
    });

    const disableButton = await screen.findByRole("button", {
      name: /turn off on this device/i,
    });
    fireEvent.click(disableButton);

    await waitFor(() => {
      expect(disable).toHaveBeenCalledTimes(1);
    });
  });

  it("shows server unconfigured notice and suspended lock copy when applicable", () => {
    renderNotificationSettingsForm({
      disabled: true,
      settings: {
        ...defaultSettings,
        webPushEnabled: false,
        vapidPublicKey: undefined,
      },
    });

    expect(
      screen.getByText(
        /notification settings are locked while this account is suspended/i,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/push delivery unavailable on this server/i),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /save preferences/i }),
    ).toBeDisabled();
  });
});

const defaultSettings: NotificationSettingsViewData = {
  webPushEnabled: true,
  vapidPublicKey: "BTestVapidPublicKey",
  preferences: {
    pushQuestionsEnabled: true,
    pushAnswersEnabled: true,
    pushSocialEnabled: false,
  },
  subscriptions: [
    {
      id: "sub_1",
      endpointHash: "a".repeat(64),
      userAgentLabel: "Chrome on Linux",
      createdAt: "2026-06-01T12:00:00.000Z",
      lastUsedAt: null,
    },
  ],
};

function renderNotificationSettingsForm({
  disabled = false,
  pushClient,
  result,
  settings = defaultSettings,
}: {
  disabled?: boolean;
  pushClient?: NonNullable<
    Parameters<typeof NotificationSettingsForm>[0]["pushClient"]
  >;
  result?: NotificationSettingsSubmissionResult;
  settings?: NotificationSettingsViewData;
} = {}) {
  const router = createMemoryRouter(
    [
      {
        path: "/settings/notifications",
        element: (
          <NotificationSettingsForm
            disabled={disabled}
            pushClient={pushClient}
            result={result}
            settings={settings}
          />
        ),
      },
    ],
    { initialEntries: ["/settings/notifications"] },
  );

  return render(<RouterProvider router={router} />);
}

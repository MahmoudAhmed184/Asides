import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { PushOptInBanner } from "~/features/notifications/components/push-opt-in-banner";
import { PUSH_BANNER_DISMISSED_STORAGE_KEY } from "~/features/notifications/push-client";

describe("PushOptInBanner", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("renders nothing when Web Push is disabled on the server", () => {
    renderBanner({ webPushEnabled: false });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("invites opt-in when permission is default and remembers dismissal", async () => {
    const enable = vi.fn().mockResolvedValue({
      status: "enabled",
      id: "sub_1",
      userAgentLabel: "Chrome",
      endpointHash: "h1",
    });

    renderBanner({
      pushClient: {
        getStatus: vi.fn().mockResolvedValue({
          support: "supported",
          permission: "default",
          hasBrowserSubscription: false,
          isRegisteredForAccount: false,
        }),
        enable,
      },
    });

    await waitFor(() => {
      expect(screen.getByText("Turn on push notifications")).toBeInTheDocument();
    });
    expect(enable).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Turn on" }));
    await waitFor(() => {
      expect(enable).toHaveBeenCalledWith({
        vapidPublicKey: "BTestVapidPublicKey",
      });
    });

    const { unmount } = renderBanner({
      pushClient: {
        getStatus: vi.fn().mockResolvedValue({
          support: "supported",
          permission: "default",
          hasBrowserSubscription: false,
          isRegisteredForAccount: false,
        }),
        enable,
      },
    });
    const dismissButtons = await screen.findAllByRole("button", {
      name: "Dismiss push notifications prompt",
    });
    const secondDismissButton = dismissButtons[0];
    if (secondDismissButton === undefined) {
      throw new Error("Expected dismiss button");
    }
    fireEvent.click(secondDismissButton);
    expect(window.localStorage.getItem(PUSH_BANNER_DISMISSED_STORAGE_KEY)).toBe(
      "1",
    );
    unmount();
  });

  it("shows iOS Home Screen instructions when opened outside standalone mode", async () => {
    renderBanner({
      pushClient: {
        getStatus: vi.fn().mockResolvedValue({
          support: "ios_install_required",
          permission: "unsupported",
          hasBrowserSubscription: false,
          isRegisteredForAccount: false,
        }),
        enable: vi.fn(),
      },
    });

    await waitFor(() => {
      expect(
        screen.getByText("Get lock-screen alerts on iPhone and iPad"),
      ).toBeInTheDocument();
    });
  });
});

function renderBanner({
  pushClient,
  registeredEndpointHashes = [],
  vapidPublicKey = "BTestVapidPublicKey",
  webPushEnabled = true,
}: {
  webPushEnabled?: boolean;
  vapidPublicKey?: string;
  registeredEndpointHashes?: string[];
  pushClient?: NonNullable<
    Parameters<typeof PushOptInBanner>[0]["pushClient"]
  >;
} = {}) {
  const router = createMemoryRouter(
    [
      {
        path: "/notifications",
        element: (
          <PushOptInBanner
            pushClient={pushClient}
            registeredEndpointHashes={registeredEndpointHashes}
            vapidPublicKey={vapidPublicKey}
            webPushEnabled={webPushEnabled}
          />
        ),
      },
    ],
    { initialEntries: ["/notifications"] },
  );

  return render(<RouterProvider router={router} />);
}

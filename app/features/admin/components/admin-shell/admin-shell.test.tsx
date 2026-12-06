import { fireEvent, render, screen } from "@testing-library/react";
import { createMemoryRouter, Link, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";

import { AdminShell } from "~/features/admin/components/admin-shell/admin-shell";

describe("AdminShell", () => {
  it("highlights the Admin pill and unread notification dot across /admin routes", () => {
    for (const initialEntry of ["/admin", "/admin/reports/rep_1"]) {
      const router = createMemoryRouter(
        [
          {
            path: "/admin",
            element: (
              <AdminShell
                shell={{
                  profileHref: "/moderator",
                  unreadNotificationCount: 2,
                }}
              >
                <div>Queue workspace</div>
              </AdminShell>
            ),
          },
          {
            path: "/admin/reports/:reportId",
            element: (
              <AdminShell
                shell={{
                  profileHref: "/moderator",
                  unreadNotificationCount: 2,
                }}
              >
                <div>Case workspace</div>
              </AdminShell>
            ),
          },
        ],
        { initialEntries: [initialEntry] },
      );

      const view = render(<RouterProvider router={router} />);
      const notificationsLink = screen.getByRole("link", {
        name: "Notifications",
      });

      expect(screen.getByRole("link", { name: "Admin" })).toHaveAttribute(
        "aria-current",
        "page",
      );
      expect(screen.getByRole("link", { name: "Feed" })).not.toHaveAttribute(
        "aria-current",
      );
      expect(
        notificationsLink.querySelector("[aria-hidden='true'].bg-accent"),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("navigation", { name: "Primary app navigation" }),
      ).toHaveClass("md:max-w-[52rem]");

      view.unmount();
    }
  });

  it("marks main busy and forwards pending navigation state during route transitions", () => {
    const router = createMemoryRouter(
      [
        {
          path: "/admin",
          element: (
            <AdminShell
              shell={{
                profileHref: "/moderator",
                unreadNotificationCount: 0,
              }}
            >
              <Link to="/feed">Leave admin</Link>
            </AdminShell>
          ),
        },
        {
          path: "/feed",
          loader: () => new Promise<never>(() => undefined),
          element: <div>Feed page</div>,
        },
      ],
      { initialEntries: ["/admin"] },
    );

    render(<RouterProvider router={router} />);

    const main = screen.getByRole("main");
    expect(main).not.toHaveAttribute("aria-busy");
    expect(main).not.toHaveClass("opacity-70");

    fireEvent.click(screen.getByRole("link", { name: "Leave admin" }));

    expect(screen.getByRole("main")).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("main")).toHaveClass("opacity-70");
    expect(screen.getByRole("link", { name: "Feed" })).toHaveAttribute(
      "data-pending",
    );
  });
});

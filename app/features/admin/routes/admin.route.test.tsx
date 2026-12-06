import { render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";

import AdminRoute, { meta } from "~/features/admin/routes/admin.route";

describe("AdminRoute", () => {
  it("exposes the moderation page title", () => {
    expect(meta()).toEqual([{ title: "Admin reports | Asides" }]);
  });

  it("renders the moderation queue inside AdminShell with active Admin navigation", () => {
    const props = {
      loaderData: {
        shell: {
          profileHref: "/moderator",
          unreadNotificationCount: 2,
        },
        queue: {
          status: "open",
          counts: {
            open: 1,
            reviewed: 0,
            actioned: 4,
            dismissed: 2,
          },
          reports: [
            {
              id: "rep_open_1",
              reason: "private_information",
              status: "open",
              targetType: "question",
              targetLabel: "Private question",
              targetStatus: "inbox",
              contentPreview: "Shared a home address.",
              detailsPreview: "Contains private contact details.",
              metadata: ["Signed-in sender"],
              createdAt: "2026-05-31T12:00:00.000Z",
            },
          ],
          nextCursor: undefined,
        },
      },
      matches: [],
      params: {},
    } as unknown as ComponentProps<typeof AdminRoute>;

    const router = createMemoryRouter(
      [
        {
          path: "/admin",
          element: <AdminRoute {...props} />,
        },
      ],
      { initialEntries: ["/admin"] },
    );

    render(<RouterProvider router={router} />);

    expect(
      screen.getByRole("heading", { name: "Moderation queue" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Admin" }),
    ).toHaveAttribute("aria-current", "page");
    expect(screen.getByText("Private information")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Review" })).toHaveAttribute(
      "href",
      "/admin/reports/rep_open_1",
    );
  });
});

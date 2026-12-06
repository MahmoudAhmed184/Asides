import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ComponentProps } from "react";
import { createMemoryRouter, RouterProvider, useLoaderData } from "react-router";
import { toast } from "sonner";
import { describe, expect, it, vi } from "vitest";

import AdminReportDetailRoute, {
  meta,
} from "~/features/admin/routes/admin.reports.$reportId.route";

vi.mock("sonner", () => ({
  toast: {
    error: vi.fn(),
    info: vi.fn(),
    success: vi.fn(),
    warning: vi.fn(),
  },
}));

describe("AdminReportDetailRoute", () => {
  it("exposes the report detail page title", () => {
    expect(meta()).toEqual([{ title: "Admin report detail | Asides" }]);
  });
  it("renders UnavailableState with accessible queue recovery link when report is missing", () => {
    const props = {
      loaderData: {
        status: "not_found",
        shell: {
          profileHref: "/moderator",
          unreadNotificationCount: 0,
        },
      },
      matches: [],
      params: { reportId: "rep_missing" },
    } as unknown as ComponentProps<typeof AdminReportDetailRoute>;

    const router = createMemoryRouter(
      [
        {
          path: "/admin/reports/:reportId",
          element: <AdminReportDetailRoute {...props} />,
        },
      ],
      { initialEntries: ["/admin/reports/rep_missing"] },
    );

    render(<RouterProvider router={router} />);

    expect(
      screen.getByRole("heading", { name: "Report not found" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Back to queue" }),
    ).toHaveAttribute("href", "/admin");
  });

  it("renders the two-column case workstation when the report is found", () => {
    const props = {
      loaderData: {
        status: "found",
        shell: {
          profileHref: "/moderator",
          unreadNotificationCount: 1,
        },
        detail: {
          report: {
            id: "rep_found_1",
            reason: "harassment",
            status: "open",
            details: "Repeated abusive replies.",
            targetType: "thread_item",
            reviewedAt: null,
            createdAt: "2026-05-31T12:00:00.000Z",
          },
          target: {
            type: "thread_item",
            label: "Public answer",
            status: "published",
            answerText: "Offending published answer body.",
            questionText: "Prompt text?",
            ownerProfile: { username: "person" },
            publicHref: "/person/a/thr_1#item-titem_1",
            deletedAt: null,
            deletedBy: null,
            publishedAt: "2026-05-30T12:00:00.000Z",
            createdAt: "2026-05-30T12:00:00.000Z",
          },
          availableActions: ["dismiss", "remove_public_content"],
          related: {
            sameTargetReports: [],
            previousAdminActions: [],
            questionSafetyCounts: null,
          },
        },
      },
      matches: [],
      params: { reportId: "rep_found_1" },
    } as unknown as ComponentProps<typeof AdminReportDetailRoute>;

    const router = createMemoryRouter(
      [
        {
          action() {
            return null;
          },
          path: "/admin/reports/:reportId",
          element: <AdminReportDetailRoute {...props} />,
        },
      ],
      { initialEntries: ["/admin/reports/rep_found_1"] },
    );

    render(<RouterProvider router={router} />);

    expect(
      screen.getByRole("heading", { name: "Report review" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to queue" })).toHaveAttribute(
      "href",
      "/admin",
    );
    expect(
      screen.getByRole("heading", { name: "Reported public answer" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /case history/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Moderation action" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Apply action" }),
    ).toBeInTheDocument();
  });

  it("wires route useActionData responses into AdminActionForm after form submission", async () => {
    const props = {
      loaderData: {
        status: "found",
        shell: {
          profileHref: "/moderator",
          unreadNotificationCount: 0,
        },
        detail: {
          report: {
            id: "rep_action_1",
            reason: "harassment",
            status: "open",
            details: "Abusive public response.",
            targetType: "thread_item",
            reviewedAt: null,
            createdAt: "2026-05-31T12:00:00.000Z",
          },
          target: {
            type: "thread_item",
            label: "Public answer",
            status: "published",
            answerText: "Offending published answer body.",
            questionText: null,
            ownerProfile: { username: "person" },
            publicHref: "/person/a/thr_1#item-titem_1",
            deletedAt: null,
            deletedBy: null,
            publishedAt: "2026-05-30T12:00:00.000Z",
            createdAt: "2026-05-30T12:00:00.000Z",
          },
          availableActions: ["dismiss", "warn"],
          related: {
            sameTargetReports: [],
            previousAdminActions: [],
            questionSafetyCounts: null,
          },
        },
      },
      matches: [],
      params: { reportId: "rep_action_1" },
    } as unknown as ComponentProps<typeof AdminReportDetailRoute>;

    const router = createMemoryRouter(
      [
        {
          action() {
            return {
              adminAction: {
                status: "denied" as const,
                reason: "unavailable" as const,
                values: {
                  actionType: "dismiss" as const,
                  notes: "Already handled",
                },
                formError: "Report already closed by another moderator.",
              },
            };
          },
          path: "/admin/reports/:reportId",
          element: <AdminReportDetailRoute {...props} />,
        },
      ],
      { initialEntries: ["/admin/reports/rep_action_1"] },
    );

    render(<RouterProvider router={router} />);

    fireEvent.click(screen.getByRole("button", { name: "Apply action" }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Report already closed by another moderator.",
      );
    });
  });

  it("transitions to the resolved panel and shows action toast on actioned revalidation", async () => {
    let revalidated = false;
    const baseDetail = {
      report: {
        id: "rep_resolve_1",
        reason: "harassment" as const,
        status: "open" as const,
        details: "Abusive public response.",
        targetType: "thread_item" as const,
        reviewedAt: null,
        createdAt: "2026-05-31T12:00:00.000Z",
      },
      target: {
        type: "thread_item" as const,
        label: "Public answer",
        status: "published",
        answerText: "Offending published answer body.",
        questionText: null,
        ownerProfile: { username: "person" },
        publicHref: "/person/a/thr_1#item-titem_1",
        deletedAt: null,
        deletedBy: null,
        publishedAt: "2026-05-30T12:00:00.000Z",
        createdAt: "2026-05-30T12:00:00.000Z",
      },
      availableActions: ["dismiss" as const, "warn" as const],
      related: {
        sameTargetReports: [],
        previousAdminActions: [],
        questionSafetyCounts: null,
      },
    };
    const shell = {
      profileHref: "/moderator",
      unreadNotificationCount: 0,
    };

    function RouteHarness() {
      const loaderData = useLoaderData<
        ComponentProps<typeof AdminReportDetailRoute>["loaderData"]
      >();

      return (
        <AdminReportDetailRoute
          {...({
            loaderData,
            matches: [],
            params: { reportId: "rep_resolve_1" },
          } as unknown as ComponentProps<typeof AdminReportDetailRoute>)}
        />
      );
    }

    const router = createMemoryRouter(
      [
        {
          loader() {
            return revalidated
              ? {
                  status: "found" as const,
                  shell,
                  detail: {
                    ...baseDetail,
                    report: {
                      ...baseDetail.report,
                      status: "actioned" as const,
                      reviewedAt: "2026-05-31T12:05:00.000Z",
                    },
                    availableActions: [],
                  },
                }
              : {
                  status: "found" as const,
                  shell,
                  detail: baseDetail,
                };
          },
          action() {
            revalidated = true;
            return {
              adminAction: {
                status: "actioned" as const,
                actionType: "warn" as const,
                reportId: "rep_resolve_1",
              },
            };
          },
          path: "/admin/reports/:reportId",
          element: <RouteHarness />,
          HydrateFallback: () => null,
        },
      ],
      { initialEntries: ["/admin/reports/rep_resolve_1"] },
    );

    render(<RouterProvider router={router} />);

    fireEvent.click(await screen.findByRole("combobox", { name: "Action" }));
    fireEvent.click(screen.getByRole("option", { name: "Warn account" }));
    fireEvent.click(screen.getByRole("button", { name: "Apply action" }));

    await waitFor(() => {
      expect(
        screen.getByText(
          "This report is marked Actioned. No further moderation actions are available.",
        ),
      ).toBeInTheDocument();
    });
    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith(
        "Warn account applied.",
        expect.objectContaining({
          id: "action-toast:success:Warn account applied.:",
        }),
      );
    });
    expect(
      screen.queryByRole("button", { name: "Apply action" }),
    ).not.toBeInTheDocument();
  });
});

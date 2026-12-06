import { render, screen, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";

import { ReportQueue } from "~/features/admin/components/report-queue/report-queue";
import type { AdminReportQueueViewData } from "~/features/admin/types/admin.types";

describe("ReportQueue", () => {
  it("links to the next cursor while retaining the active status", () => {
    renderQueue(createQueue());

    expect(screen.getByRole("link", { name: /older reports/i })).toHaveAttribute(
      "href",
      "/admin?status=reviewed&cursor=cursor_1",
    );
    const reviewedTab = screen.getByRole("link", { name: /reviewed 21/i });
    expect(reviewedTab).toHaveAttribute("aria-current", "page");
    expect(reviewedTab).toHaveClass("whitespace-nowrap", "flex-auto");
  });

  it("renders report reason, target excerpt, reporter note, and review link", () => {
    renderQueue(
      createQueue({
        reports: [
          {
            id: "report_1",
            reason: "threats",
            status: "reviewed",
            targetType: "thread_item",
            targetLabel: "Public answer by @example_user",
            targetStatus: "published",
            contentPreview: "Reported answer content excerpt.",
            detailsPreview: "Contains an explicit threat.",
            metadata: ["thread published", "visible state known"],
            createdAt: "2026-05-31T12:00:00.000Z",
          },
        ],
      }),
    );

    expect(screen.getByText("Threats")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Public answer by @example_user" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Reported answer content excerpt."),
    ).toBeInTheDocument();
    expect(screen.getByText(/Contains an explicit threat\./)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Review" })).toHaveAttribute(
      "href",
      "/admin/reports/report_1",
    );
  });

  it("offers a direct link back to open reports when an empty tab has open items", () => {
    renderQueue(
      createQueue({
        status: "dismissed",
        counts: { open: 3, reviewed: 0, actioned: 1, dismissed: 0 },
        reports: [],
        nextCursor: undefined,
      }),
    );

    expect(screen.getByText("No dismissed reports")).toBeInTheDocument();
    expect(
      screen.getByText("There are currently no dismissed reports."),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /review 3 open/i })).toHaveAttribute(
      "href",
      "/admin",
    );
  });

  it("renders empty open queue guidance without redundant open CTA", () => {
    renderQueue(
      createQueue({
        status: "open",
        counts: { open: 0, reviewed: 0, actioned: 0, dismissed: 0 },
        reports: [],
        nextCursor: undefined,
      }),
    );

    expect(screen.getByText("No open reports")).toBeInTheDocument();
    expect(
      screen.getByText(
        "New safety reports will appear here as soon as they need review.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: /review .* open/i }),
    ).not.toBeInTheDocument();
  });

  it("shows missing target indicator, mismatched status badge, and clean metadata list", () => {
    const { container } = renderQueue(
      createQueue({
        status: "reviewed",
        reports: [
          {
            id: "report_missing",
            reason: "self_harm",
            status: "dismissed",
            targetType: "question",
            targetLabel: "Missing target",
            targetStatus: "missing",
            contentPreview: "Reported target no longer exists.",
            detailsPreview: null,
            metadata: ["Guest sender"],
            createdAt: "2026-05-31T12:00:00.000Z",
          },
        ],
      }),
    );

    const row = screen.getByRole("article");
    expect(screen.getByText("Self-harm")).toBeInTheDocument();
    expect(screen.getByText("Target missing")).toBeInTheDocument();
    expect(within(row).getByText("Dismissed")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /open 0/i })).toHaveClass(
      "focus-visible:ring-inset",
    );
    expect(container.querySelector("article ul")).toHaveTextContent(
      "Guest sender",
    );
    expect(row.textContent).not.toContain("·");
  });
});

function renderQueue(queue: AdminReportQueueViewData) {
  const router = createMemoryRouter(
    [
      {
        path: "/admin",
        element: <ReportQueue queue={queue} />,
      },
    ],
    { initialEntries: ["/admin?status=reviewed"] },
  );

  return render(<RouterProvider router={router} />);
}

function createQueue(
  overrides: Partial<AdminReportQueueViewData> = {},
): AdminReportQueueViewData {
  return {
    status: "reviewed",
    counts: {
      open: 0,
      reviewed: 21,
      actioned: 0,
      dismissed: 0,
    },
    reports: [
      {
        id: "report_1",
        reason: "harassment",
        status: "reviewed",
        targetType: "question",
        targetLabel: "Private question",
        targetStatus: "inbox",
        contentPreview: "What should I read next?",
        detailsPreview: null,
        metadata: [],
        createdAt: "2026-05-31T12:00:00.000Z",
      },
    ],
    nextCursor: "cursor_1",
    ...overrides,
  };
}

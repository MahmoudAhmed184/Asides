import { render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";

import { RelatedActivityPanel } from "~/features/admin/components/related-activity-panel";
import { ReportDetail } from "~/features/admin/components/report-detail";
import type { AdminReportDetailViewData } from "~/features/admin/types/admin.types";

describe("Admin report case file", () => {
  it("formats target status and shows public link when a thread item is published", () => {
    const detail = createDetail();
    detail.target = {
      type: "thread_item",
      label: "Public answer",
      status: "published",
      questionText: "Why did you say that?",
      answerText: "An offending published response.",
      ownerProfile: { username: "owner" },
      publicHref: "/owner/a/thr_1",
      deletedAt: null,
      deletedBy: null,
      publishedAt: "2026-05-30T10:00:00.000Z",
      createdAt: "2026-05-30T10:00:00.000Z",
    };

    renderCaseFile(detail);

    expect(
      screen.getByRole("heading", { name: "Reported public answer" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        (_, node) => node?.tagName === "P" && node.textContent === "By @owner",
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/Public answer by @owner/i),
    ).not.toBeInTheDocument();
    expect(screen.getByText("Published", { selector: "dd" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open public page" })).toHaveAttribute(
      "href",
      "/owner/a/thr_1",
    );
    expect(screen.getByText("Current")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "report_0" })).toHaveAttribute(
      "href",
      "/admin/reports/report_0",
    );
    expect(screen.getByText("Same device or browser")).toBeInTheDocument();
    expect(screen.getByText("4")).toBeInTheDocument();
  });

  it("renders hidden question text, null submission details, reviewed timestamp, and note-free actions cleanly", () => {
    const detail = createDetail();
    detail.report = {
      ...detail.report,
      details: null,
      status: "reviewed",
      reviewedAt: "2026-05-31T14:00:00.000Z",
    };
    detail.target = {
      type: "thread_item",
      label: "Public answer",
      status: "hidden",
      questionText: null,
      answerText: "Hidden answer specimen.",
      ownerProfile: { username: "owner" },
      publicHref: null,
      deletedAt: null,
      deletedBy: null,
      publishedAt: null,
      createdAt: "2026-05-30T10:00:00.000Z",
    };
    detail.related.previousAdminActions = [
      {
        id: "act_no_notes",
        actionType: "hide_profile",
        notes: null,
        createdAt: "2026-05-31T13:30:00.000Z",
      },
    ];

    renderCaseFile(detail);

    expect(screen.getByText("Hidden", { selector: "dd" })).toBeInTheDocument();
    expect(screen.getByText("Not published")).toBeInTheDocument();
    expect(
      screen.getByText("No additional details supplied by the reporter."),
    ).toBeInTheDocument();
    expect(screen.queryByText("Not reviewed")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Open public page" }),
    ).not.toBeInTheDocument();
    expect(screen.getByText("Hide profile")).toBeInTheDocument();
  });

  it("hides the public link when a thread item has been removed by a moderator", () => {
    renderCaseFile(createDetail());

    expect(screen.getByText("Removed by moderator")).toBeInTheDocument();
    expect(screen.queryByText("removed_by_moderator")).not.toBeInTheDocument();
    expect(screen.getByText(/May 31, 2026.*by moderator/i)).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Open public page" }),
    ).not.toBeInTheDocument();
  });

  it("formats profile target status cleanly and hides public link when inactive", () => {
    const activeDetail = createDetail();
    activeDetail.target = {
      type: "profile",
      label: "Profile @owner",
      status: "active",
      username: "owner",
      displayName: "Owner Name",
      bio: "Example bio",
      publicHref: "/owner",
      createdAt: "2026-05-30T10:00:00.000Z",
    };

    const activeView = renderCaseFile(activeDetail);
    expect(
      screen.getByRole("heading", { name: "Reported profile" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Active")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open public page" })).toHaveAttribute(
      "href",
      "/owner",
    );
    activeView.unmount();

    const inactiveDetail = createDetail();
    inactiveDetail.target = {
      type: "profile",
      label: "Profile @owner",
      status: "inactive",
      username: "owner",
      displayName: "Owner Name",
      bio: null,
      publicHref: null,
      createdAt: "2026-05-30T10:00:00.000Z",
    };

    renderCaseFile(inactiveDetail);
    expect(screen.getByText("Inactive")).toBeInTheDocument();
    expect(screen.queryByText("inactive")).not.toBeInTheDocument();
    expect(screen.getByText("No public bio set.")).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Open public page" }),
    ).not.toBeInTheDocument();
  });

  it("renders question targets and empty related activity states cleanly", () => {
    const detail = createDetail();
    detail.target = {
      type: "question",
      label: "Private question",
      status: "inbox",
      text: "Repeated unwanted message.",
      identity: "account_anonymous",
      senderLabel: "Account-backed anonymous sender",
      recipientProfile: { username: "recipient" },
      deletedAt: null,
      createdAt: "2026-05-30T10:00:00.000Z",
    };
    detail.related = {
      sameTargetReports: [],
      previousAdminActions: [],
      questionSafetyCounts: null,
    };

    renderCaseFile(detail);

    expect(
      screen.getByRole("heading", { name: "Reported question" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Repeated unwanted message."),
    ).toBeInTheDocument();
    expect(screen.getByText("Account anonymous")).toBeInTheDocument();
    expect(screen.getByText("No related reports recorded.")).toBeInTheDocument();
    expect(
      screen.getByText("No previous moderation actions logged."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Repeated message counts only apply to reported questions."),
    ).toBeInTheDocument();
  });

  it("renders missing target guidance cleanly", () => {
    const detail = createDetail();
    detail.target = {
      type: "missing",
      label: "Missing target",
      status: "missing",
    };

    const router = createMemoryRouter([
      {
        path: "/",
        element: <ReportDetail detail={detail} />,
      },
    ]);

    render(<RouterProvider router={router} />);

    expect(
      screen.getByRole("heading", { name: "Missing target" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "This content or account has already been permanently deleted or is no longer stored.",
      ),
    ).toBeInTheDocument();
  });
});

function renderCaseFile(detail: AdminReportDetailViewData) {
  const router = createMemoryRouter([
    {
      path: "/",
      element: (
        <>
          <ReportDetail detail={detail} />
          <RelatedActivityPanel
            currentReportId={detail.report.id}
            related={detail.related}
          />
        </>
      ),
    },
  ]);

  return render(<RouterProvider router={router} />);
}

function createDetail(): AdminReportDetailViewData {
  return {
    report: {
      id: "report_1",
      reason: "harassment",
      status: "open",
      details: "Targeted harassment in reply.",
      targetType: "thread_item",
      reviewedAt: null,
      createdAt: "2026-05-31T12:00:00.000Z",
    },
    target: {
      type: "thread_item",
      label: "Public answer",
      status: "removed_by_moderator",
      questionText: "Why did you say that?",
      answerText: "An offending published response.",
      ownerProfile: { username: "owner" },
      publicHref: null,
      deletedAt: "2026-05-31T13:00:00.000Z",
      deletedBy: "admin",
      publishedAt: "2026-05-30T10:00:00.000Z",
      createdAt: "2026-05-30T10:00:00.000Z",
    },
    availableActions: [],
    related: {
      sameTargetReports: [
        {
          id: "report_1",
          reason: "harassment",
          status: "open",
          createdAt: "2026-05-31T12:00:00.000Z",
        },
        {
          id: "report_0",
          reason: "spam_scam",
          status: "dismissed",
          createdAt: "2026-05-29T12:00:00.000Z",
        },
      ],
      previousAdminActions: [
        {
          id: "act_1",
          actionType: "warn",
          notes: "First moderation notice.",
          createdAt: "2026-05-31T12:30:00.000Z",
        },
      ],
      questionSafetyCounts: {
        sameSafetyFingerprintQuestionCount: 4,
        sameIpQuestionCount: 2,
        sameNormalizedTextQuestionCount: 1,
      },
    },
  };
}

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it, vi } from "vitest";

import { AdminActionForm } from "~/features/admin/components/admin-action-form";
import type {
  AdminReportActionResult,
  AdminReportStatus,
} from "~/features/admin/types/admin.types";
import type { AdminActionType } from "~/features/admin/validations/admin-validation-constants";

describe("AdminActionForm", () => {
  it("opens confirmation before applying severe moderation actions", () => {
    renderAdminActionForm();

    selectAction("Remove public content");
    fireEvent.change(screen.getByLabelText("Notes"), {
      target: { value: "Published private information." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Apply action" }));

    const dialog = screen.getByRole("alertdialog", {
      name: "Remove public content?",
    });
    expect(dialog).toBeInTheDocument();
    expect(
      within(dialog).getByRole("button", { name: "Remove public content" }),
    ).toBeEnabled();
  });

  it("lets dismiss submit without a confirmation dialog", () => {
    renderAdminActionForm();

    expect(screen.getByText("Optional")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Apply action" }));

    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("shows required notes inline and updates guidance for severe actions", () => {
    renderAdminActionForm();

    selectAction("Remove public content");
    expect(screen.getByText("Required")).toBeInTheDocument();
    expect(
      screen.getByText(/Removes the reported answer from public threads\./),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Apply action" }));

    expect(
      screen.getByText("Notes are required for this action."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Notes")).toHaveFocus();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("renders a calm resolution panel when no moderation actions remain", () => {
    renderAdminActionForm({
      availableActions: [],
      reportStatus: "dismissed",
    });

    expect(
      screen.getByText(
        "This report is marked Dismissed. No further moderation actions are available.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("combobox", { name: "Action" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Apply action" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Back to queue" }),
    ).toHaveAttribute("href", "/admin");
  });

  it("requires confirmation without mandatory notes for hide_profile and closes on cancel", () => {
    renderAdminActionForm();

    selectAction("Hide profile");
    expect(screen.getByText("Optional")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Hides the profile and its public answers from public view. Requires confirmation.",
      ),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Apply action" }));

    expect(
      screen.getByRole("alertdialog", { name: "Hide profile?" }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("shows an inline alert and restores submitted values when actionResult is denied", () => {
    renderAdminActionForm({
      actionResult: {
        status: "denied",
        reason: "unavailable",
        values: {
          actionType: "warn",
          notes: "Duplicate review attempt",
        },
        formError: "Report already closed by another moderator.",
      },
    });

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Report already closed by another moderator.",
    );
    expect(screen.getByLabelText("Notes")).toHaveValue(
      "Duplicate review attempt",
    );
    expect(screen.getByRole("combobox", { name: "Action" })).toHaveTextContent(
      "Warn account",
    );
  });

  it("submits confirmation dialog action when Apply button is clicked", async () => {
    const onSubmitAction = vi.fn(() => null);
    renderAdminActionForm({ onSubmitAction });

    selectAction("Remove public content");
    fireEvent.change(screen.getByLabelText("Notes"), {
      target: { value: "Removes doxxing content." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Apply action" }));
    fireEvent.click(
      within(
        screen.getByRole("alertdialog", { name: "Remove public content?" }),
      ).getByRole("button", { name: "Remove public content" }),
    );

    await waitFor(() => {
      expect(onSubmitAction).toHaveBeenCalledTimes(1);
    });
  });

  it("clears stale server notes errors when editing notes or switching to dismiss", () => {
    const view = renderAdminActionForm({
      actionResult: {
        status: "invalid",
        fieldErrors: { notes: "Enter moderator notes." },
        values: { actionType: "remove_public_content", notes: "" },
        formError: "Enter moderator notes.",
      },
    });

    expect(screen.getByText("Enter moderator notes.")).toBeInTheDocument();
    expect(screen.getByLabelText("Notes")).toHaveAttribute(
      "aria-invalid",
      "true",
    );

    fireEvent.change(screen.getByLabelText("Notes"), {
      target: { value: "Added rationale." },
    });

    expect(
      screen.queryByText("Enter moderator notes."),
    ).not.toBeInTheDocument();
    expect(screen.getByLabelText("Notes")).not.toHaveAttribute("aria-invalid");
    view.unmount();

    renderAdminActionForm({
      actionResult: {
        status: "invalid",
        fieldErrors: { notes: "Enter moderator notes." },
        values: { actionType: "remove_public_content", notes: "" },
        formError: "Enter moderator notes.",
      },
    });

    selectAction("Dismiss report");
    expect(
      screen.queryByText("Enter moderator notes."),
    ).not.toBeInTheDocument();
  });

  it("clears actionType errors on selection change and inline form/length errors on note edits", () => {
    const actionTypeView = renderAdminActionForm({
      actionResult: {
        status: "invalid",
        fieldErrors: { actionType: "Choose a moderation action." },
        values: { actionType: "unknown", notes: "" },
        formError: "Choose a moderation action.",
      },
    });

    expect(screen.getByText("Choose a moderation action.")).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Action" })).toHaveAttribute(
      "aria-invalid",
      "true",
    );

    selectAction("Warn account");
    expect(
      screen.queryByText("Choose a moderation action."),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Action" })).not.toHaveAttribute(
      "aria-invalid",
    );
    actionTypeView.unmount();

    const longNoteView = renderAdminActionForm({
      actionResult: {
        status: "invalid",
        fieldErrors: {
          notes: "Notes must be 1,000 characters or fewer.",
        },
        values: {
          actionType: "warn",
          notes: "x".repeat(1_001),
        },
        formError: "Notes must be 1,000 characters or fewer.",
      },
    });

    expect(
      screen.getByText("Notes must be 1,000 characters or fewer."),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Notes"), {
      target: { value: "Short note." },
    });
    expect(
      screen.queryByText("Notes must be 1,000 characters or fewer."),
    ).not.toBeInTheDocument();
    longNoteView.unmount();

    renderAdminActionForm({
      actionResult: {
        status: "invalid",
        fieldErrors: {},
        values: { actionType: "dismiss", notes: "" },
        formError: "Moderation submission could not be validated.",
      },
    });

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Moderation submission could not be validated.",
    );
    fireEvent.change(screen.getByLabelText("Notes"), {
      target: { value: "Clarifying note." },
    });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("validates notes length client-side before confirming and keeps length errors across action switches", () => {
    const onSubmitAction = vi.fn(() => null);
    renderAdminActionForm({ onSubmitAction });

    selectAction("Warn account");
    fireEvent.change(screen.getByLabelText("Notes"), {
      target: { value: "x".repeat(1_001) },
    });
    fireEvent.click(screen.getByRole("button", { name: "Apply action" }));

    expect(
      screen.getByText("Notes must be 1,000 characters or fewer."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Notes")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(screen.getByLabelText("Notes")).toHaveFocus();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(onSubmitAction).not.toHaveBeenCalled();

    // Switching to another optional-notes action keeps the over-limit error visible.
    selectAction("Dismiss report");
    expect(
      screen.getByText("Notes must be 1,000 characters or fewer."),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Apply action" }));
    expect(onSubmitAction).not.toHaveBeenCalled();
  });
});

function selectAction(name: string) {
  fireEvent.click(screen.getByRole("combobox", { name: "Action" }));
  fireEvent.click(screen.getByRole("option", { name }));
}

function renderAdminActionForm({
  actionResult,
  availableActions = [
    "dismiss",
    "warn",
    "suspend_7_days",
    "suspend_30_days",
    "permanent_suspension",
    "hide_profile",
    "remove_public_content",
  ],
  onSubmitAction,
  reportStatus,
}: {
  actionResult?: AdminReportActionResult | undefined;
  availableActions?: AdminActionType[];
  onSubmitAction?: () => null;
  reportStatus?: AdminReportStatus;
} = {}) {
  const router = createMemoryRouter([
    {
      action: onSubmitAction ?? (() => null),
      element: (
        <AdminActionForm
          actionResult={actionResult}
          availableActions={availableActions}
          reportStatus={reportStatus}
        />
      ),
      path: "/",
    },
  ]);

  return render(<RouterProvider router={router} />);
}

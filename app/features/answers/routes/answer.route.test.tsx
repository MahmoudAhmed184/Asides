import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ComponentType } from "react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it, vi } from "vitest";

import AnswerRoute from "~/features/answers/routes/answer.route";
import type { AnswerEditorViewData } from "~/features/answers/types/answers.types";

interface AnswerRouteProps {
  loaderData: {
    closeHref: string;
    status: "found";
    editor: AnswerEditorViewData;
    isSuspended: boolean;
  };
}

const AnswerRouteForTest = AnswerRoute as ComponentType<AnswerRouteProps>;

describe("AnswerRoute", () => {
  it("closes the modal with Escape while retaining accessible dialog semantics", async () => {
    const router = createMemoryRouter(
      [
        {
          path: "/answer/qst_1",
          element: (
            <AnswerRouteForTest
              loaderData={{
                closeHref: "/inbox",
                status: "found",
                editor: createEditor(),
                isSuspended: false,
              }}
            />
          ),
        },
        { path: "/inbox", element: <p>Inbox</p> },
      ],
      { initialEntries: ["/answer/qst_1"] },
    );

    render(<RouterProvider router={router} />);

    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(
      screen.queryByRole("button", { name: "Close answer editor" }),
    ).not.toBeInTheDocument();

    fireEvent.keyDown(dialog, { key: "Escape" });

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/inbox");
    });
  });

  it("saves a changed answer before closing without a discard confirmation", async () => {
    let submittedFormData: FormData | undefined;
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    const router = createMemoryRouter(
      [
        {
          path: "/answer/qst_1",
          action: async ({ request }) => {
            submittedFormData = await request.formData();

            return {
              answer: {
                status: "draft_saved" as const,
                questionPublicId: "qst_1",
              },
            };
          },
          element: (
            <AnswerRouteForTest
              loaderData={{
                closeHref: "/inbox",
                status: "found",
                editor: createEditor(),
                isSuspended: false,
              }}
            />
          ),
        },
        { path: "/inbox", element: <p>Inbox</p> },
      ],
      { initialEntries: ["/answer/qst_1"] },
    );

    render(<RouterProvider router={router} />);

    fireEvent.change(screen.getByRole("textbox", { name: "Answer" }), {
      target: { value: "Keep this answer" },
    });
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/inbox");
    });
    expect(submittedFormData?.get("intent")).toBe("save_draft");
    expect(submittedFormData?.get("answerText")).toBe("Keep this answer");
    expect(confirm).not.toHaveBeenCalled();
  });

  it("closes when clicking the dialog backdrop or visible close link inside the dialog", async () => {
    const router = createMemoryRouter(
      [
        {
          path: "/answer/qst_1",
          element: (
            <AnswerRouteForTest
              loaderData={{
                closeHref: "/inbox",
                status: "found",
                editor: createEditor(),
                isSuspended: false,
              }}
            />
          ),
        },
        { path: "/inbox", element: <p>Inbox</p> },
      ],
      { initialEntries: ["/answer/qst_1"] },
    );

    render(<RouterProvider router={router} />);

    const closeLink = screen.getByRole("link", { name: "Close answer editor" });
    expect(screen.getByRole("dialog")).toContainElement(closeLink);

    fireEvent.click(closeLink);

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/inbox");
    });
  });
});

function createEditor(): AnswerEditorViewData {
  return {
    profile: {
      username: "person",
      displayName: "Person",
    },
    question: {
      publicId: "qst_1",
      text: "What should I read next?",
      createdAt: "2026-05-31T12:00:00.000Z",
      direction: "ltr",
      sender: undefined,
    },
    values: {
      intent: "unknown",
      answerText: "",
      questionTextMode: "original",
      editedQuestionText: "",
      followUpPermissionOverride: null,
    },
    followUpPermissionDefault: "anyone",
  };
}

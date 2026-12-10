import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";

import { NotificationList } from "~/features/notifications/components/notification-list";
import type {
  NotificationView
} from "~/features/notifications/services/notification.service.server";;

describe("NotificationList", () => {
  it("renders safe labels and links without private notification target text", () => {
    renderNotificationList({
      notifications: [
        {
          ...createNotificationView(),
          questionText: "Secret private question",
          answerText: "Secret private answer",
          ipHash: "ip_hash_secret",
        } as unknown as NotificationView,
      ],
    });

    expect(screen.getByText("Your answer got a new like.")).toBeInTheDocument();
    expect(screen.getByText("Liker @liker")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /liker @liker/i })).toHaveAttribute(
      "href",
      "/liker",
    );
    expect(screen.getByRole("button", { name: "Mark read" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open thread" })).toHaveAttribute(
      "href",
      "/person/a/thread_public_1#item-item_public_1",
    );
    expect(screen.queryByText("Secret private question")).not.toBeInTheDocument();
    expect(screen.queryByText("Secret private answer")).not.toBeInTheDocument();
    expect(screen.queryByText("ip_hash_secret")).not.toBeInTheDocument();
  });

  it("renders generic mark-read actions when no safe target exists", () => {
    renderNotificationList({
      notifications: [
        createNotificationView({
          actor: undefined,
          targetHref: undefined,
          type: "follow_up_asked",
        }),
      ],
    });

    expect(screen.getByText("You received a follow-up.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mark read" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /liker/i })).not.toBeInTheDocument();
  });

  it("renders question_received copy with Answer modal link for inbox items and Inbox fallback for filtered items", async () => {
    const { router } = renderNotificationList({
      notifications: [
        createNotificationView({
          id: "notif_inbox_question",
          type: "question_received",
          actor: undefined,
          isRead: true,
          targetHref: "/answer/qst_1",
        }),
        createNotificationView({
          id: "notif_filtered_question",
          type: "question_received",
          actor: undefined,
          targetHref: "/filtered",
        }),
      ],
    });

    expect(screen.getAllByText("You received a new question.")).toHaveLength(2);
    const answerLink = screen.getByRole("link", { name: "Answer" });
    expect(answerLink).toHaveAttribute("href", "/answer/qst_1");
    expect(screen.getByRole("link", { name: "Inbox" })).toHaveAttribute(
      "href",
      "/filtered",
    );

    fireEvent.click(answerLink);

    await waitFor(() => {
      expect(router.state.location.search).toBe("?answerQuestionId=qst_1");
    });
    expect(router.state.location.mask?.pathname).toBe("/answer/qst_1");
  });

  it("opens thread notifications with contextual modal params", async () => {
    const { router } = renderNotificationList({
      notifications: [
        createNotificationView({
          isRead: true,
        }),
      ],
    });

    fireEvent.click(screen.getByRole("link", { name: "Open thread" }));

    await waitFor(() => {
      expect(router.state.location.search).toBe(
        "?threadUsername=person&threadPublicId=thread_public_1",
      );
    });
    expect(router.state.location.pathname).toBe("/");
    expect(router.state.location.mask?.pathname).toBe(
      "/person/a/thread_public_1",
    );
    expect(router.state.location.mask?.hash).toBe("#item-item_public_1");
  });
  it("marks unread notifications quietly when opening a target link", async () => {
    let submittedFormData: FormData | undefined;
    const router = createMemoryRouter(
      [
        {
          path: "/",
          element: (
            <NotificationList notifications={[createNotificationView()]} />
          ),
          action: async ({ request }) => {
            submittedFormData = await request.formData();
            return {
              notification: {
                status: "marked_read",
                redirectTo: "/notifications",
              },
              quiet: true,
            };
          },
        },
      ],
      {
        initialEntries: ["/"],
      },
    );

    render(<RouterProvider router={router} />);

    fireEvent.click(screen.getByRole("link", { name: "Open thread" }));

    await waitFor(() => {
      expect(submittedFormData?.get("_quiet")).toBe("1");
    });
    expect(submittedFormData?.get("intent")).toBe("mark_read");
    expect(submittedFormData?.get("redirectTo")).toBe("notifications");
  });
});

function renderNotificationList({
  notifications,
}: {
  notifications: NotificationView[];
}) {
  const router = createMemoryRouter(
    [
      {
        path: "/",
        element: <NotificationList notifications={notifications} />,
      },
    ],
    {
      initialEntries: ["/"],
    },
  );

  return {
    router,
    ...render(<RouterProvider router={router} />),
  };
}

function createNotificationView(
  overrides: Partial<NotificationView> = {},
): NotificationView {
  return {
    id: "notification_1",
    type: "answer_liked",
    createdAt: "2026-05-31T12:00:00.000Z",
    isRead: false,
    actor: {
      displayName: "Liker",
      username: "liker",
      avatarUrl: null,
    },
    targetHref: "/person/a/thread_public_1#item-item_public_1",
    ...overrides,
  };
}

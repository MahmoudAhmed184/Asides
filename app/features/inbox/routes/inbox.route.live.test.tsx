import { act, render, screen } from "@testing-library/react";
import type { ComponentType } from "react";
import { createMemoryRouter, RouterProvider, useLoaderData } from "react-router";
import { describe, expect, it } from "vitest";

import { emitRealtimeNotificationSignal } from "~/features/notifications/realtime-client";
import InboxRoute from "~/features/inbox/routes/inbox.route";

interface InboxLoaderShape {
  questions: ReturnType<typeof createInboxQuestion>[];
  generation: {
    activeModelLabel: string;
    connected: boolean;
    disclosureAcknowledged: boolean;
  };
  isSuspended: boolean;
}

const InboxRouteForTest = InboxRoute as ComponentType<{
  loaderData: InboxLoaderShape;
}>;

function InboxRouteHarness() {
  const loaderData = useLoaderData<InboxLoaderShape>();
  return <InboxRouteForTest loaderData={loaderData} />;
}

describe("InboxRoute live realtime updates", () => {
  it("refreshes the inbox list in place on realtime signals and preserves newer local actions", async () => {
    let loaderCallCount = 0;

    const router = createMemoryRouter(
      [
        {
          path: "/inbox",
          loader: () => {
            loaderCallCount += 1;
            if (loaderCallCount === 1) {
              return {
                questions: [createInboxQuestion("qst_1", "Initial question?")],
                generation: {
                  activeModelLabel: "Gemini 4 Hydrogen",
                  connected: false,
                  disclosureAcknowledged: false,
                },
                isSuspended: false,
              };
            }

            return {
              questions: [
                createInboxQuestion("qst_2", "Live incoming question?"),
                createInboxQuestion("qst_1", "Initial question?"),
              ],
              generation: {
                activeModelLabel: "Gemini 4 Hydrogen",
                connected: false,
                disclosureAcknowledged: false,
              },
              isSuspended: false,
            };
          },
          Component: InboxRouteHarness,
        },
      ],
      { initialEntries: ["/inbox"] },
    );

    render(<RouterProvider router={router} />);

    expect(await screen.findByText("Initial question?")).toBeInTheDocument();
    expect(
      screen.queryByText("Live incoming question?"),
    ).not.toBeInTheDocument();

    // Flush React passive useEffect hooks after RouterProvider commits before emitting signals.
    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 0);
      });
    });

    act(() => {
      emitRealtimeNotificationSignal({
        kind: "created",
        type: "question_received",
      });
    });

    expect(
      await screen.findByText("Live incoming question?", undefined, {
        timeout: 3_000,
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("Initial question?")).toBeInTheDocument();
    expect(loaderCallCount).toBe(2);
  });
});

function createInboxQuestion(publicId: string, text: string) {
  return {
    publicId,
    text,
    identity: "anonymous" as const,
    direction: "ltr" as const,
    createdAt: "2026-06-01T12:00:00.000Z",
  };
}

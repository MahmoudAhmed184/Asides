import { render, screen } from "@testing-library/react";
import type { ComponentType } from "react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";

import HomeRoute, { shouldRevalidate } from "~/features/home/routes/home.route";

interface HomeRouteProps {
  loaderData: {
    databaseConfigured: boolean;
  };
}

const HomeRouteForTest = HomeRoute as ComponentType<HomeRouteProps>;

describe("HomeRoute", () => {
  it("renders the foundation homepage", () => {
    renderHomeRoute(true);

    expect(
      screen.getByRole("heading", {
        name: /one link for people to ask you anything/i,
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /have an invite\? sign in/i }),
    ).toHaveAttribute("href", "/login");
    expect(
      screen.getByRole("form", { name: /request beta access/i }),
    ).toBeInTheDocument();
  });

  it("shows a disabled waitlist state without database configuration", () => {
    renderHomeRoute(false);

    expect(screen.getByRole("textbox", { name: /email/i })).toBeDisabled();
    expect(
      screen.queryByText(/waitlist storage is disabled/i),
    ).not.toBeInTheDocument();
  });

  it("skips revalidation on navigation and failed mutations", () => {
    expect(
      shouldRevalidate({
        defaultShouldRevalidate: true,
        formMethod: undefined,
      } as unknown as Parameters<typeof shouldRevalidate>[0]),
    ).toBe(false);

    expect(
      shouldRevalidate({
        actionStatus: 400,
        defaultShouldRevalidate: true,
        formMethod: "POST",
      } as unknown as Parameters<typeof shouldRevalidate>[0]),
    ).toBe(false);

    expect(
      shouldRevalidate({
        actionStatus: 200,
        defaultShouldRevalidate: true,
        formMethod: "POST",
      } as unknown as Parameters<typeof shouldRevalidate>[0]),
    ).toBe(true);
  });
});

function renderHomeRoute(databaseConfigured: boolean) {
  const router = createMemoryRouter(
    [
      {
        path: "/",
        element: <HomeRouteForTest loaderData={{ databaseConfigured }} />,
      },
    ],
    {
      initialEntries: ["/"],
    },
  );

  render(<RouterProvider router={router} />);
}

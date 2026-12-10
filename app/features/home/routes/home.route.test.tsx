import { render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";

import HomeRoute from "~/features/home/routes/home.route";

describe("HomeRoute", () => {
  it("renders the homepage with direct Google sign-in navigation and no waitlist or invite UI", () => {
    renderHomeRoute();

    expect(
      screen.getByRole("heading", {
        name: /one link for people to ask you anything/i,
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /get started/i }),
    ).toHaveAttribute("href", "/login");
    expect(
      screen.getByRole("link", { name: /sign in with google/i }),
    ).toHaveAttribute("href", "/login");
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByText(/waitlist|invite/i)).not.toBeInTheDocument();
  });

  it("uses compact vertical spacing across landing sections", () => {
    const { container } = renderHomeRoute();
    const sectionsStack = container.querySelector("main > div");
    const heroSection = container.querySelector("main section");

    expect(sectionsStack).toHaveClass("gap-8", "sm:gap-10");
    expect(heroSection).not.toHaveClass("lg:min-h-[calc(100svh-12rem)]");
  });
});

function renderHomeRoute() {
  const router = createMemoryRouter(
    [
      {
        path: "/",
        element: <HomeRoute />,
      },
    ],
    {
      initialEntries: ["/"],
    },
  );

  return render(<RouterProvider router={router} />);
}

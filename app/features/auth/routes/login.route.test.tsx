import { render, screen } from "@testing-library/react";
import type { ComponentType } from "react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";

import LoginRoute, { shouldRevalidate } from "~/features/auth/routes/login.route";
import { getPostAuthRedirectPath } from "~/features/auth/services/post-auth-redirect.service.server";
import type { AuthProviderStatus } from "~/lib/config.types";

interface LoginRouteProps {
  loaderData: {
    auth: AuthProviderStatus;
  };
}

const LoginRouteForTest = LoginRoute as ComponentType<LoginRouteProps>;

describe("LoginRoute", () => {
  it("renders auth configuration status without exposing secrets", () => {
    renderLoginRoute({
      databaseConfigured: false,
      googleConfigured: false,
    });

    expect(
      screen.getByRole("heading", { level: 1, name: /your questions are waiting/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 2, name: /sign in to asides/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/not configured in this environment/i),
    ).toBeInTheDocument();
    expect(screen.queryByText(/secret/i)).not.toBeInTheDocument();
  });

  it("renders Google provider disabled state and omits magic-link or invite inputs", () => {
    renderLoginRoute({
      databaseConfigured: true,
      googleConfigured: false,
    });

    expect(
      screen.getByRole("button", { name: /continue with google/i }),
    ).toBeDisabled();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /magic link/i }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/invite/i)).not.toBeInTheDocument();
  });

  it("enables configured Google sign-in", () => {
    renderLoginRoute({
      databaseConfigured: true,
      googleConfigured: true,
    });

    expect(
      screen.getByRole("button", { name: /continue with google/i }),
    ).toBeEnabled();
    expect(
      screen.queryByText(/not configured in this environment/i),
    ).not.toBeInTheDocument();
  });

  it("uses login as the auth callback target before the session exists", () => {
    expect(getPostAuthRedirectPath()).toBe("/login");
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

function renderLoginRoute(auth: AuthProviderStatus) {
  const router = createMemoryRouter(
    [
      {
        path: "/",
        element: <LoginRouteForTest loaderData={{ auth }} />,
      },
    ],
    {
      initialEntries: ["/"],
    },
  );

  render(<RouterProvider router={router} />);
}

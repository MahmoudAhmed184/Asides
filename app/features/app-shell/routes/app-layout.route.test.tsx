import { render, screen } from "@testing-library/react";
import type { ComponentType } from "react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";

import {
  ErrorBoundary,
  shouldRevalidate,
} from "~/features/app-shell/routes/app-layout.route";

describe("app layout route", () => {
  it("skips revalidation on ordinary GET navigations and non-account mutations", () => {
    expect(shouldRevalidateBetween("/feed", "/inbox")).toBe(false);
    expect(
      shouldRevalidateBetween("/feed", "/feed", {
        formMethod: "POST",
        formAction: "/likes",
      }),
    ).toBe(false);
    expect(
      shouldRevalidateBetween("/settings/privacy", "/settings/privacy", {
        formMethod: "POST",
        formAction: "/settings/privacy",
      }),
    ).toBe(false);
  });

  it("revalidates on /settings/account mutations and authentication boundary changes", () => {
    expect(
      shouldRevalidateBetween("/settings/account", "/settings/account", {
        formMethod: "POST",
        formAction: "/settings/account",
      }),
    ).toBe(true);
    expect(
      shouldRevalidateBetween("/settings/account", "/settings/account/", {
        formMethod: "POST",
      }),
    ).toBe(true);
    expect(shouldRevalidateBetween("/login", "/feed")).toBe(true);
    expect(shouldRevalidateBetween("/feed", "/login")).toBe(true);
  });

  it("keeps a safe return path around a nested route error", () => {
    const Boundary = ErrorBoundary as unknown as ComponentType<{
      error: unknown;
      loaderData: undefined;
    }>;
    const router = createMemoryRouter([
      {
        path: "/",
        element: (
          <Boundary
            error={new Error("private database detail")}
            loaderData={undefined}
          />
        ),
      },
    ]);

    render(<RouterProvider router={router} />);

    expect(
      screen.getByRole("heading", { name: "Something went wrong" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Return to feed" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("private database detail"),
    ).not.toBeInTheDocument();
  });
});

function shouldRevalidateBetween(
  currentPath: string,
  nextPath: string,
  overrides: Partial<Parameters<typeof shouldRevalidate>[0]> = {},
) {
  return shouldRevalidate({
    currentParams: {},
    currentUrl: new URL(currentPath, "https://app.example.test"),
    defaultShouldRevalidate: true,
    nextParams: {},
    nextUrl: new URL(nextPath, "https://app.example.test"),
    ...overrides,
  });
}

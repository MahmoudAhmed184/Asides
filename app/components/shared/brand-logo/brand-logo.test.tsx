import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { BrandLogo } from "~/components/shared/brand-logo/brand-logo";

describe("BrandLogo", () => {
  it("renders a single accessible image element using theme-scoped WebP backgrounds", () => {
    const { container } = render(<BrandLogo />);
    const logo = screen.getByRole("img", { name: "Askora" });

    expect(logo).toBeInTheDocument();
    expect(container.querySelectorAll("img")).toHaveLength(0);
    expect(logo).toHaveClass(
      "aspect-[1413/329]",
      "h-8",
      "bg-contain",
      "bg-left",
      "bg-no-repeat",
      "bg-[url('/askora-logo-light.webp')]",
      "dark:bg-[url('/askora-logo-dark.webp')]",
    );
  });

  it("supports height overrides without dropping theme assets", () => {
    render(<BrandLogo className="h-9" />);
    const logo = screen.getByRole("img", { name: "Askora" });

    expect(logo).toHaveClass(
      "aspect-[1413/329]",
      "h-9",
      "bg-[url('/askora-logo-light.webp')]",
      "dark:bg-[url('/askora-logo-dark.webp')]",
    );
    expect(logo).not.toHaveClass("h-8");
  });
});

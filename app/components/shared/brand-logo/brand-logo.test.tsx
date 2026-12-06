import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { BrandLogo } from "~/components/shared/brand-logo/brand-logo";

describe("BrandLogo", () => {
  it("renders a single accessible image element with a flat vector mark and wordmark", () => {
    const { container } = render(<BrandLogo />);
    const logo = screen.getByRole("img", { name: "Asides" });

    expect(logo).toBeInTheDocument();
    expect(container.querySelectorAll("img")).toHaveLength(0);
    expect(logo).toHaveClass("inline-flex", "h-8", "items-center");
    expect(logo.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    expect(logo).toHaveTextContent("Asides");
  });

  it("supports height overrides cleanly", () => {
    render(<BrandLogo className="h-9" />);
    const logo = screen.getByRole("img", { name: "Asides" });

    expect(logo).toHaveClass("h-9");
    expect(logo).not.toHaveClass("h-8");
  });
});

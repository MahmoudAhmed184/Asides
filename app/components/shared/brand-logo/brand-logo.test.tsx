import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import askoraLogoDark from "~/assets/askora-logo-dark.webp";
import askoraLogoLight from "~/assets/askora-logo-light.webp";
import { BrandLogo } from "~/components/shared/brand-logo/brand-logo";

describe("BrandLogo", () => {
  it("renders a single accessible image element using fingerprinted theme-scoped WebP backgrounds", () => {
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
      "bg-[image:var(--brand-logo-light)]",
      "dark:bg-[image:var(--brand-logo-dark)]",
    );
    expect(logo.style.getPropertyValue("--brand-logo-light")).toBe(
      `url("${askoraLogoLight}")`,
    );
    expect(logo.style.getPropertyValue("--brand-logo-dark")).toBe(
      `url("${askoraLogoDark}")`,
    );
  });

  it("supports height overrides without dropping theme assets", () => {
    render(<BrandLogo className="h-9" />);
    const logo = screen.getByRole("img", { name: "Askora" });

    expect(logo).toHaveClass(
      "aspect-[1413/329]",
      "h-9",
      "bg-[image:var(--brand-logo-light)]",
      "dark:bg-[image:var(--brand-logo-dark)]",
    );
    expect(logo).not.toHaveClass("h-8");
    expect(logo.style.getPropertyValue("--brand-logo-light")).toBe(
      `url("${askoraLogoLight}")`,
    );
    expect(logo.style.getPropertyValue("--brand-logo-dark")).toBe(
      `url("${askoraLogoDark}")`,
    );
  });
});

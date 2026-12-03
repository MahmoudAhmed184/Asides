import { describe, expect, it } from "vitest";

import { cn } from "~/lib/utils";

describe("cn", () => {
  it("handles empty, falsy, conditional, and array inputs", () => {
    expect(cn()).toBe("");
    expect(cn(false, null, undefined, "")).toBe("");
    expect(cn("flex", ["items-center", { "gap-2": true, hidden: false }])).toBe(
      "flex items-center gap-2",
    );
  });

  it("resolves sizing and shorthand size overrides", () => {
    expect(cn("h-8", "h-9")).toBe("h-9");
    expect(cn("h-10 px-4", "size-10 p-0")).toBe("size-10 p-0");
    expect(cn("w-full max-w-lg", "max-w-2xl")).toBe("w-full max-w-2xl");
    expect(cn("size-8", "w-10")).toBe("size-8 w-10");
  });

  it("resolves padding and margin directional overrides cleanly", () => {
    expect(cn("p-6 pt-0", "p-4")).toBe("p-4");
    expect(cn("p-6", "pt-0")).toBe("p-6 pt-0");
    expect(cn("px-3.5", "px-2 pr-3")).toBe("px-2 pr-3");
    expect(cn("mt-4", "-mt-2")).toBe("-mt-2");
  });

  it("keeps distinct bg-*, text-*, border-*, and shadow-* groups separate", () => {
    expect(
      cn(
        "bg-contain bg-left bg-no-repeat bg-[image:var(--brand-logo-light)] dark:bg-[image:var(--brand-logo-dark)] h-8",
        "h-9",
      ),
    ).toBe(
      "bg-contain bg-left bg-no-repeat bg-[image:var(--brand-logo-light)] dark:bg-[image:var(--brand-logo-dark)] h-9",
    );
    expect(cn("text-sm text-left text-muted-foreground", "text-foreground")).toBe(
      "text-sm text-left text-foreground",
    );
    expect(cn("text-sm text-muted-foreground", "text-[0.82rem]")).toBe(
      "text-muted-foreground text-[0.82rem]",
    );
    expect(cn("border border-border bg-card", "border-primary bg-primary")).toBe(
      "border border-primary bg-primary",
    );
    expect(
      cn("border border-dashed border-border", "border-solid border-primary"),
    ).toBe("border border-solid border-primary");
    expect(
      cn("shadow-card", "shadow-[0_4px_14px_var(--accent-glow)]"),
    ).toBe("shadow-[0_4px_14px_var(--accent-glow)]");
  });

  it("scopes conflicts to matching variant and important prefixes", () => {
    expect(cn("bg-primary hover:bg-primary/95", "hover:bg-card")).toBe(
      "bg-primary hover:bg-card",
    );
    expect(cn("bg-card", "dark:bg-surface")).toBe("bg-card dark:bg-surface");
    expect(cn("h-8", "!h-9")).toBe("h-8 !h-9");
    expect(
      cn(
        "focus-visible:ring-[3px] focus-visible:ring-ring/30",
        "focus-visible:ring-destructive/30",
      ),
    ).toBe("focus-visible:ring-[3px] focus-visible:ring-destructive/30");
  });

  it("preserves custom non-Tailwind class names while deduplicating exact repeats", () => {
    expect(cn("toaster group", "toaster", "custom-class")).toBe(
      "group toaster custom-class",
    );
  });

  it("resolves display, flex, rounded, and font utility conflicts", () => {
    expect(cn("inline-flex items-center", "flex")).toBe("items-center flex");
    expect(cn("flex-row gap-2", "flex-col")).toBe("gap-2 flex-col");
    expect(cn("rounded-3xl", "rounded-xl")).toBe("rounded-xl");
    expect(cn("font-serif font-medium", "font-bold")).toBe(
      "font-serif font-bold",
    );
  });
});

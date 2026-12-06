import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AppearanceSettingsForm } from "~/features/settings/components/appearance-settings-form";

describe("AppearanceSettingsForm", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    window.localStorage.removeItem("theme");
    document.documentElement.classList.remove("dark");
  });

  it("offers light, dark, and system options in a three-column mobile grid", () => {
    mockSystemTheme("light");
    render(<AppearanceSettingsForm />);

    const light = screen.getByRole("radio", { name: /light/i });
    const dark = screen.getByRole("radio", { name: /dark/i });
    const system = screen.getByRole("radio", { name: /system/i });

    expect(light).toBeInTheDocument();
    expect(dark).toBeInTheDocument();
    expect(system).toBeInTheDocument();
    expect(light.closest("div")).toHaveClass("grid", "grid-cols-3", "sm:flex");
  });

  it("applies and persists an explicit dark choice", () => {
    mockSystemTheme("light");
    render(<AppearanceSettingsForm />);

    fireEvent.click(screen.getByRole("radio", { name: /dark/i }));

    expect(window.localStorage.getItem("theme")).toBe("dark");
    expect(document.documentElement.classList.contains("dark")).toBe(true);
  });

  it("clears the override when returning to system", () => {
    mockSystemTheme("light");
    window.localStorage.setItem("theme", "dark");
    document.documentElement.classList.add("dark");
    render(<AppearanceSettingsForm />);

    fireEvent.click(screen.getByRole("radio", { name: /system/i }));

    expect(window.localStorage.getItem("theme")).toBeNull();
    expect(document.documentElement.classList.contains("dark")).toBe(false);
  });
});

function mockSystemTheme(theme: "light" | "dark") {
  vi.stubGlobal(
    "matchMedia",
    vi.fn().mockReturnValue({
      matches: theme === "dark",
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }),
  );
}

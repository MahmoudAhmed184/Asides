import { fireEvent, render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

import { NativeSelect, Select } from "~/components/ui/select/select";

describe("Select", () => {
  it("renders a native controlled select for server-side form submission", () => {
    const html = renderToStaticMarkup(
      <Select aria-label="Style" name="style" value="reflective">
        <option value="balanced">Balanced</option>
        <option value="reflective">Deep and reflective</option>
      </Select>,
    );

    expect(html).toMatch(/<select[^>]*aria-label="Style"/u);
    expect(html).toContain('name="style"');
    expect(html).toMatch(/<option[^>]*value="reflective"[^>]*selected/iu);
    expect(html).toContain("<svg");
    expect(html).not.toContain("data-slot=\"select-trigger\"");
  });

  it("opens an app-styled listbox and submits the selected value", () => {
    function Harness() {
      const [value, setValue] = useState("balanced");

      return (
        <form aria-label="Preferences">
          <label htmlFor="style">Style</label>
          <Select
            id="style"
            name="style"
            onValueChange={setValue}
            value={value}
          >
            <option value="balanced">Balanced</option>
            <option value="reflective">Deep and reflective</option>
          </Select>
        </form>
      );
    }

    render(<Harness />);

    const trigger = screen.getByRole("combobox", { name: "Style" });
    expect(trigger).toHaveClass(
      "motion-reduce:transition-none",
      "motion-reduce:duration-0",
      "pointer-events-auto",
    );
    fireEvent.click(trigger);
    expect(screen.getByRole("listbox")).toHaveClass("z-[80]");
    expect(screen.getByRole("option", { name: "Balanced" })).toHaveClass(
      "cursor-pointer",
      "hover:bg-primary/10",
      "data-[highlighted]:bg-primary/10",
    );
    expect(
      screen.getByRole("listbox").closest('[data-slot="select-content"]'),
    ).toHaveClass("motion-reduce:animate-none", "motion-reduce:duration-0");
    fireEvent.click(screen.getByRole("option", { name: "Deep and reflective" }));

    expect(screen.getByRole("combobox", { name: "Style" })).toHaveTextContent(
      "Deep and reflective",
    );
    expect(screen.getByRole("form", { name: "Preferences" })).toHaveFormValues({
      style: "reflective",
    });
  });

  it("closes the previous menu when another select opens", () => {
    render(
      <form aria-label="Questions">
        <label htmlFor="language">Language</label>
        <Select id="language" name="language" value="english">
          <option value="english">English</option>
          <option value="arabic">Arabic</option>
        </Select>
        <label htmlFor="style">Style</label>
        <Select id="style" name="style" value="balanced">
          <option value="balanced">Balanced</option>
          <option value="personal">Personal</option>
        </Select>
      </form>,
    );

    const language = screen.getByRole("combobox", { name: "Language" });
    const style = screen.getByRole("combobox", { name: "Style" });

    fireEvent.click(language);
    expect(language).toHaveAttribute("aria-expanded", "true");

    fireEvent.click(style);
    expect(language).toHaveAttribute("aria-expanded", "false");
    expect(style).toHaveAttribute("aria-expanded", "true");
    expect(screen.getAllByRole("listbox")).toHaveLength(1);
    expect(screen.getByRole("option", { name: "Personal" })).toBeVisible();
  });

  it("uses an empty disabled option as its placeholder", () => {
    render(
      <Select aria-label="Reason" defaultValue="" name="reason" required>
        <option disabled value="">
          Choose a reason
        </option>
        <option value="spam">Spam</option>
      </Select>,
    );

    expect(screen.getByRole("combobox", { name: "Reason" })).toHaveTextContent(
      "Choose a reason",
    );
  });

  it("keeps hydrated selections as successful native form controls", () => {
    function Harness() {
      const [value, setValue] = useState("");

      return (
        <>
          <form id="preferences" aria-label="Preferences">
            <label htmlFor="reason">Reason</label>
          </form>
          <Select
            aria-label="Reason"
            form="preferences"
            id="reason"
            name="reason"
            onValueChange={setValue}
            required
            value={value}
          >
            <option disabled value="">
              Choose a reason
            </option>
            <option value="spam">Spam</option>
          </Select>
        </>
      );
    }

    render(<Harness />);

    const form = screen.getByRole("form", { name: "Preferences" });
    const trigger = screen.getByRole("combobox", { name: "Reason" });
    expect(trigger).toHaveAttribute("id", "reason");
    expect(trigger).not.toHaveAttribute("name");
    expect(trigger).not.toHaveAttribute("form");

    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole("option", { name: "Spam" }));

    const submitted = new FormData(form as HTMLFormElement);
    expect(submitted.get("reason")).toBe("spam");

    const nativeSelect = document.querySelector<HTMLSelectElement>(
      'select[name="reason"]',
    );

    if (nativeSelect === null) {
      throw new Error("expected the hydrated native select");
    }
    expect(nativeSelect).toHaveAttribute("form", "preferences");
    expect(nativeSelect).toHaveAttribute("hidden");
    expect(nativeSelect).not.toHaveAttribute("aria-hidden");
    expect(nativeSelect).toBeRequired();
    expect(nativeSelect).toHaveValue("spam");
  });

  it("renders NativeSelect with a data-slot attribute", () => {
    render(
      <NativeSelect aria-label="Fallback" defaultValue="one" name="fallback">
        <option value="one">One</option>
      </NativeSelect>,
    );

    expect(
      screen.getByRole("combobox", { name: "Fallback" }),
    ).toHaveAttribute("data-slot", "native-select");
  });

  it("serializes an empty sentinel back to an empty value", () => {
    render(
      <form aria-label="Preferences">
        <Select aria-label="Reason" name="reason" value="">
          <option disabled value="">
            Choose a reason
          </option>
          <option value="spam">Spam</option>
        </Select>
      </form>,
    );

    const form = screen.getByRole("form", { name: "Preferences" });
    expect(new FormData(form as HTMLFormElement).get("reason")).toBe("");
  });

  it("synchronizes an uncontrolled default value after a Radix selection", () => {
    render(
      <form aria-label="Preferences">
        <Select aria-label="Reason" defaultValue="spam" name="reason">
          <option value="spam">Spam</option>
          <option value="abuse">Abuse</option>
        </Select>
      </form>,
    );

    const form = screen.getByRole("form", { name: "Preferences" });
    fireEvent.click(screen.getByRole("combobox", { name: "Reason" }));
    fireEvent.click(screen.getByRole("option", { name: "Abuse" }));

    expect(new FormData(form as HTMLFormElement).get("reason")).toBe("abuse");
  });

  it("supports keyboard navigation, Escape, and outside click", () => {
    render(
      <div>
        <button type="button">Outside</button>
        <Select aria-label="Reason" defaultValue="spam" name="reason">
          <option value="spam">Spam</option>
          <option disabled value="disabled-opt">
            Disabled
          </option>
          <option value="abuse">Abuse</option>
        </Select>
      </div>,
    );

    const trigger = screen.getByRole("combobox", { name: "Reason" });
    trigger.focus();

    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    expect(trigger).toHaveAttribute("aria-expanded", "true");

    // ArrowDown skips disabled option and highlights Abuse
    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    fireEvent.keyDown(trigger, { key: "Enter" });
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(trigger).toHaveTextContent("Abuse");
    expect(trigger).toHaveFocus();

    // Escape closes and restores focus
    fireEvent.keyDown(trigger, { key: " " });
    expect(screen.getByRole("listbox")).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();

    // Outside pointerDown closes
    fireEvent.click(trigger);
    expect(screen.getByRole("listbox")).toBeInTheDocument();
    fireEvent.pointerDown(screen.getByRole("button", { name: "Outside" }));
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("forwards aria-invalid and error styles on SSR NativeSelectShell and NativeSelect, and scrolls active options", () => {
    const ssrHtml = renderToStaticMarkup(
      <Select aria-invalid="true" aria-label="Reason" name="reason" value="">
        <option disabled value="">
          Choose a reason
        </option>
        <option value="spam">Spam</option>
      </Select>,
    );

    expect(ssrHtml).toMatch(/<select[^>]*aria-invalid="true"/u);
    expect(ssrHtml).toContain('data-placeholder=""');
    expect(ssrHtml).toContain("aria-invalid:border-destructive");
    expect(ssrHtml).toContain("aria-invalid:ring-destructive/20");

    render(
      <NativeSelect aria-invalid="true" aria-label="Fallback" defaultValue="one" name="fallback">
        <option value="one">One</option>
      </NativeSelect>,
    );
    const nativeSelect = screen.getByRole("combobox", { name: "Fallback" });
    expect(nativeSelect).toHaveAttribute("aria-invalid", "true");
    expect(nativeSelect).toHaveClass(
      "aria-invalid:border-destructive",
      "aria-invalid:ring-destructive/20",
      "focus-visible:ring-ring",
    );

    render(
      <Select aria-label="Long list" defaultValue="one" name="longList">
        <option value="one">One</option>
        <option value="two">Two</option>
      </Select>,
    );
    const trigger = screen.getByRole("combobox", { name: "Long list" });
    fireEvent.click(trigger);
    const secondOption = screen.getByRole("option", { name: "Two" });
    const scrollIntoView = vi.fn();
    secondOption.scrollIntoView = scrollIntoView;
    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    expect(scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });
  });
});

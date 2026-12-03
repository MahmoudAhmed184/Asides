import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu/dropdown-menu";

describe("DropdownMenu", () => {
  it("opens on pointerDown/click, supports keyboard navigation, and closes on Escape or outside click", () => {
    const onEdit = vi.fn();
    const onPrevented = vi.fn();

    render(
      <div>
        <button type="button">Outside</button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button">Actions</button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" side="bottom">
            <DropdownMenuGroup>
              <DropdownMenuLabel>Manage</DropdownMenuLabel>
              <DropdownMenuItem onSelect={onEdit}>Edit</DropdownMenuItem>
              <DropdownMenuItem disabled>Disabled</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onSelect={(event) => {
                  event.preventDefault();
                  onPrevented();
                }}
                variant="destructive"
              >
                Keep Open
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>,
    );

    const trigger = screen.getByRole("button", { name: "Actions" });
    expect(trigger).toHaveAttribute("aria-haspopup", "menu");
    expect(trigger).toHaveAttribute("aria-expanded", "false");

    fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false });
    expect(trigger).toHaveAttribute("aria-expanded", "true");

    const menu = screen.getByRole("menu");
    const editItem = screen.getByRole("menuitem", { name: "Edit" });
    const keepOpenItem = screen.getByRole("menuitem", { name: "Keep Open" });

    fireEvent.keyDown(menu, { key: "ArrowDown" });
    expect(editItem).toHaveFocus();

    // Skips disabled item and moves to Keep Open
    fireEvent.keyDown(menu, { key: "ArrowDown" });
    expect(keepOpenItem).toHaveFocus();

    // Prevented onSelect keeps menu open
    fireEvent.click(keepOpenItem);
    expect(onPrevented).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("menu")).toBeInTheDocument();

    // Escape closes and restores focus to trigger
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();

    // Standard onSelect closes menu
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole("menuitem", { name: "Edit" }));
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();

    // Outside pointerDown closes menu
    fireEvent.click(trigger);
    expect(screen.getByRole("menu")).toBeInTheDocument();
    fireEvent.pointerDown(screen.getByRole("button", { name: "Outside" }));
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("supports DropdownMenuRadioGroup selection", () => {
    function Harness() {
      const [value, setValue] = useState("all");

      return (
        <DropdownMenu>
          <DropdownMenuTrigger>Visibility: {value}</DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuRadioGroup onValueChange={setValue} value={value}>
              <DropdownMenuRadioItem value="all">Everyone</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="none">Nobody</DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      );
    }

    render(<Harness />);

    const trigger = screen.getByRole("button", { name: "Visibility: all" });
    fireEvent.click(trigger);

    expect(
      screen.getByRole("menuitemradio", { name: "Everyone" }),
    ).toHaveAttribute("aria-checked", "true");
    expect(
      screen.getByRole("menuitemradio", { name: "Nobody" }),
    ).toHaveAttribute("aria-checked", "false");

    fireEvent.click(screen.getByRole("menuitemradio", { name: "Nobody" }));
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Visibility: none" }),
    ).toBeInTheDocument();
  });
});

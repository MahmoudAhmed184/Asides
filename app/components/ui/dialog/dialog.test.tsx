import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";

import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog/dialog";

describe("Dialog", () => {
  it("portals with accessible semantics, locks body scroll, and restores focus on close", () => {
    function Harness() {
      const [open, setOpen] = useState(false);

      return (
        <>
          <button
            onClick={() => {
              setOpen(true);
            }}
            type="button"
          >
            Open dialog
          </button>
          <Dialog onOpenChange={setOpen} open={open}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Edit profile</DialogTitle>
                <DialogDescription>Update your display name.</DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <DialogClose asChild>
                  <button type="button">Done</button>
                </DialogClose>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </>
      );
    }

    render(<Harness />);

    const trigger = screen.getByRole("button", { name: "Open dialog" });
    trigger.focus();
    fireEvent.click(trigger);

    const dialog = screen.getByRole("dialog", { name: "Edit profile" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveAccessibleDescription("Update your display name.");
    expect(document.body.style.overflow).toBe("hidden");

    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe("");
    expect(trigger).toHaveFocus();
  });

  it("closes on Escape and overlay click unless prevented", () => {
    function Harness({ preventDismiss }: { preventDismiss: boolean }) {
      const [open, setOpen] = useState(true);

      return (
        <Dialog onOpenChange={setOpen} open={open}>
          <DialogContent
            onEscapeKeyDown={(event) => {
              if (preventDismiss) event.preventDefault();
            }}
            onInteractOutside={(event) => {
              if (preventDismiss) event.preventDefault();
            }}
          >
            <DialogTitle>Pending</DialogTitle>
            <DialogDescription>Working on it.</DialogDescription>
          </DialogContent>
        </Dialog>
      );
    }

    const { rerender } = render(<Harness preventDismiss />);

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.getByRole("dialog", { name: "Pending" })).toBeInTheDocument();

    const overlay = document.querySelector('[data-slot="dialog-overlay"]');
    expect(overlay).not.toBeNull();
    if (overlay) {
      fireEvent.pointerDown(overlay);
    }
    expect(screen.getByRole("dialog", { name: "Pending" })).toBeInTheDocument();

    rerender(<Harness preventDismiss={false} />);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

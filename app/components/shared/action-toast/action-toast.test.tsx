import { render, waitFor } from "@testing-library/react";
import { StrictMode } from "react";
import { toast } from "sonner";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  ActionToast,
  toasterMountStore,
} from "~/components/shared/action-toast/action-toast";

vi.mock("sonner", () => ({
  toast: {
    error: vi.fn(),
    info: vi.fn(),
    success: vi.fn(),
    warning: vi.fn(),
  },
}));

describe("ActionToast", () => {
  afterEach(() => {
    vi.clearAllMocks();
    toasterMountStore.resetForTesting();
  });

  it("uses one deterministic toast id for identical action feedback", async () => {
    const listener = vi.fn();
    const windowListener = vi.fn();
    const unsubscribe = toasterMountStore.subscribe(listener);
    window.addEventListener("asides:toaster-mount", windowListener);

    render(
      <StrictMode>
        <ActionToast
          message="Profile saved."
          tone="success"
          trigger={{ status: "updated" }}
        />
      </StrictMode>,
    );

    const successToast = vi.mocked(toast.success);

    await waitFor(() => {
      expect(successToast).toHaveBeenCalled();
    });

    const ids = successToast.mock.calls.map(([, options]) => options?.id);

    expect(ids.every((id) => id === ids[0])).toBe(true);
    expect(ids[0]).toBe("action-toast:success:Profile saved.:");
    expect(toasterMountStore.getSnapshot()).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(windowListener).toHaveBeenCalledTimes(1);
    expect(
      (globalThis as Record<symbol, boolean | undefined>)[
        Symbol.for("asides.toasterMountRequested")
      ],
    ).toBe(true);

    window.removeEventListener("asides:toaster-mount", windowListener);
    unsubscribe();
  });

  it("does not emit a toast or request Toaster mount without a message", () => {
    render(<ActionToast message={undefined} tone="success" />);

    expect(toasterMountStore.getSnapshot()).toBe(false);
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
    expect(toast.info).not.toHaveBeenCalled();
    expect(toast.warning).not.toHaveBeenCalled();
  });
});

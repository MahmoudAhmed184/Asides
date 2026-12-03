import {
  cloneElement,
  createContext,
  isValidElement,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import type * as React from "react";
import { createPortal } from "react-dom";

import { cn } from "~/lib/utils";

interface DialogContextValue {
  descriptionId: string;
  open: boolean;
  setOpen: (nextOpen: boolean) => void;
  titleId: string;
}

const DialogContext = createContext<DialogContextValue | null>(null);

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

let activeScrollLockCount = 0;
let previousBodyOverflow = "";
const openDialogStack: symbol[] = [];

function lockBodyScroll() {
  if (typeof document === "undefined") {
    return () => undefined;
  }

  if (activeScrollLockCount === 0) {
    previousBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
  }

  activeScrollLockCount += 1;

  return () => {
    activeScrollLockCount = Math.max(0, activeScrollLockCount - 1);

    if (activeScrollLockCount === 0) {
      document.body.style.overflow = previousBodyOverflow;
    }
  };
}

function useDialogContext() {
  const context = useContext(DialogContext);

  if (context === null) {
    throw new Error("Dialog components must be rendered inside Dialog");
  }

  return context;
}

function assignRef<T>(ref: React.Ref<T> | undefined, node: T | null) {
  if (typeof ref === "function") {
    ref(node);
  } else if (ref !== null && ref !== undefined) {
    ref.current = node;
  }
}

type SlotProps = Record<string, unknown> & {
  ref?: React.Ref<HTMLElement> | undefined;
};

function cloneSlotElement(
  children: React.ReactNode,
  slotProps: SlotProps,
): React.ReactElement | null {
  if (!isValidElement<SlotProps>(children)) {
    return null;
  }

  const childProps = children.props;
  const mergedProps: SlotProps = {
    ...slotProps,
    ...childProps,
  };

  for (const [key, slotValue] of Object.entries(slotProps)) {
    const childValue = childProps[key];

    if (
      /^on[A-Z]/.test(key) &&
      typeof slotValue === "function" &&
      typeof childValue === "function"
    ) {
      mergedProps[key] = (...args: unknown[]) => {
        (childValue as (...callArgs: unknown[]) => void)(...args);
        (slotValue as (...callArgs: unknown[]) => void)(...args);
      };
    }
  }

  const slotRef = slotProps.ref;
  const childRef = childProps.ref;

  if (slotRef !== undefined && childRef !== undefined) {
    mergedProps.ref = (node: HTMLElement | null) => {
      assignRef(childRef, node);
      assignRef(slotRef, node);
    };
  }

  return cloneElement(children, mergedProps);
}

function isDefaultPrevented(event: Event) {
  return event.defaultPrevented;
}

interface DialogProps {
  children?: React.ReactNode;
  defaultOpen?: boolean | undefined;
  modal?: boolean | undefined;
  onOpenChange?: ((open: boolean) => void) | undefined;
  open?: boolean | undefined;
}

function Dialog({
  children,
  defaultOpen = false,
  onOpenChange,
  open: controlledOpen,
}: DialogProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
  const id = useId();
  const open = controlledOpen ?? uncontrolledOpen;

  const setOpen = useCallback(
    (nextOpen: boolean) => {
      if (controlledOpen === undefined) {
        setUncontrolledOpen(nextOpen);
      }

      onOpenChange?.(nextOpen);
    },
    [controlledOpen, onOpenChange],
  );

  return (
    <DialogContext.Provider
      value={{
        descriptionId: `${id}-description`,
        open,
        setOpen,
        titleId: `${id}-title`,
      }}
    >
      {children}
    </DialogContext.Provider>
  );
}

interface DialogCloseProps extends React.ComponentProps<"button"> {
  asChild?: boolean | undefined;
}

function DialogClose({
  asChild,
  children,
  onClick,
  ...props
}: DialogCloseProps) {
  const { setOpen } = useDialogContext();

  const handleClick: React.MouseEventHandler<HTMLElement> = (event) => {
    onClick?.(event as React.MouseEvent<HTMLButtonElement>);

    if (!event.defaultPrevented) {
      setOpen(false);
    }
  };

  if (asChild) {
    return cloneSlotElement(children, {
      ...props,
      "data-slot": "dialog-close",
      onClick: handleClick,
    });
  }

  return (
    <button
      data-slot="dialog-close"
      onClick={handleClick}
      type="button"
      {...props}
    >
      {children}
    </button>
  );
}

interface DialogContentProps extends React.ComponentProps<"div"> {
  onCloseAutoFocus?: ((event: Event) => void) | undefined;
  onEscapeKeyDown?: ((event: KeyboardEvent) => void) | undefined;
  onInteractOutside?: ((event: Event) => void) | undefined;
  onOpenAutoFocus?: ((event: Event) => void) | undefined;
  onPointerDownOutside?: ((event: Event) => void) | undefined;
  overlayClassName?: string | undefined;
}

function DialogContent({
  children,
  className,
  onCloseAutoFocus,
  onEscapeKeyDown,
  onInteractOutside,
  onOpenAutoFocus,
  onPointerDownOutside,
  overlayClassName,
  ref,
  ...props
}: DialogContentProps) {
  const { descriptionId, open, setOpen, titleId } = useDialogContext();
  const contentRef = useRef<HTMLDivElement | null>(null);
  const onEscapeRef = useRef(onEscapeKeyDown);
  const onOpenAutoFocusRef = useRef(onOpenAutoFocus);
  const onCloseAutoFocusRef = useRef(onCloseAutoFocus);

  useEffect(() => {
    onEscapeRef.current = onEscapeKeyDown;
    onOpenAutoFocusRef.current = onOpenAutoFocus;
    onCloseAutoFocusRef.current = onCloseAutoFocus;
  });

  useEffect(() => {
    if (!open) {
      return;
    }

    const dialogToken = Symbol("dialog");
    openDialogStack.push(dialogToken);
    const previouslyFocused =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const unlockScroll = lockBodyScroll();

    const openEvent = new Event("openAutoFocus", { cancelable: true });
    onOpenAutoFocusRef.current?.(openEvent);

    if (!openEvent.defaultPrevented && contentRef.current) {
      const firstFocusable =
        contentRef.current.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
      (firstFocusable ?? contentRef.current).focus({ preventScroll: true });
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (openDialogStack[openDialogStack.length - 1] !== dialogToken) {
        return;
      }

      if (event.key === "Escape") {
        if (event.defaultPrevented) {
          return;
        }

        onEscapeRef.current?.(event);

        if (!isDefaultPrevented(event)) {
          event.preventDefault();
          setOpen(false);
        }
      } else if (event.key === "Tab" && contentRef.current) {
        const focusable = Array.from(
          contentRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
        );

        if (focusable.length === 0) {
          event.preventDefault();
          contentRef.current.focus();
          return;
        }

        const first = focusable[0];
        const last = focusable[focusable.length - 1];

        if (event.shiftKey) {
          if (
            document.activeElement === first ||
            !contentRef.current.contains(document.activeElement)
          ) {
            event.preventDefault();
            last?.focus();
          }
        } else if (
          document.activeElement === last ||
          !contentRef.current.contains(document.activeElement)
        ) {
          event.preventDefault();
          first?.focus();
        }
      }
    }

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      const tokenIndex = openDialogStack.lastIndexOf(dialogToken);

      if (tokenIndex !== -1) {
        openDialogStack.splice(tokenIndex, 1);
      }

      document.removeEventListener("keydown", handleKeyDown);
      unlockScroll();

      const closeEvent = new Event("closeAutoFocus", { cancelable: true });
      onCloseAutoFocusRef.current?.(closeEvent);

      if (!closeEvent.defaultPrevented && previouslyFocused?.isConnected) {
        previouslyFocused.focus({ preventScroll: true });
      }
    };
  }, [open, setOpen]);

  if (!open || typeof document === "undefined") {
    return null;
  }

  function handleOverlayPointerDown() {
    const pointerEvent = new Event("pointerDownOutside", { cancelable: true });
    onPointerDownOutside?.(pointerEvent);

    const interactEvent = new Event("interactOutside", { cancelable: true });
    onInteractOutside?.(interactEvent);

    if (!pointerEvent.defaultPrevented && !interactEvent.defaultPrevented) {
      setOpen(false);
    }
  }

  return createPortal(
    <>
      <div
        aria-hidden="true"
        className={cn(
          "fixed inset-0 z-[70] bg-background/88 backdrop-blur-sm data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0 motion-reduce:animate-none",
          overlayClassName,
        )}
        data-slot="dialog-overlay"
        data-state="open"
        onPointerDown={handleOverlayPointerDown}
      />
      <div
        aria-describedby={descriptionId}
        aria-labelledby={titleId}
        aria-modal="true"
        className={cn(
          "fixed left-1/2 top-1/2 z-[70] flex max-h-[calc(100svh-2rem)] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 flex-col gap-4 overflow-y-auto rounded-2xl border bg-card p-5 text-card-foreground shadow-card-hover duration-200 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 motion-reduce:animate-none motion-reduce:duration-0",
          className,
        )}
        data-slot="dialog-content"
        data-state="open"
        ref={(node) => {
          contentRef.current = node;
          assignRef(ref, node);
        }}
        role="dialog"
        tabIndex={-1}
        {...props}
      >
        {children}
      </div>
    </>,
    document.body,
  );
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn("flex flex-col gap-2 text-left", className)}
      data-slot="dialog-header"
      {...props}
    />
  );
}

function DialogFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "flex flex-col-reverse gap-2 sm:flex-row sm:justify-end",
        className,
      )}
      data-slot="dialog-footer"
      {...props}
    />
  );
}

function DialogTitle({ className, ...props }: React.ComponentProps<"h2">) {
  const { titleId } = useDialogContext();

  return (
    <h2
      className={cn("text-base font-semibold", className)}
      data-slot="dialog-title"
      id={titleId}
      {...props}
    />
  );
}

function DialogDescription({ className, ...props }: React.ComponentProps<"p">) {
  const { descriptionId } = useDialogContext();

  return (
    <p
      className={cn("text-sm leading-6 text-muted-foreground", className)}
      data-slot="dialog-description"
      id={descriptionId}
      {...props}
    />
  );
}

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
};

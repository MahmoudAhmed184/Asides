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

import { buttonVariants } from "~/components/ui/button/button-variants";
import { cn } from "~/lib/utils";

interface AlertDialogContextValue {
  cancelRef: React.RefObject<HTMLElement | null>;
  descriptionId: string;
  open: boolean;
  setCancelNode: (node: HTMLElement | null) => void;
  setOpen: (nextOpen: boolean) => void;
  titleId: string;
}

const AlertDialogContext = createContext<AlertDialogContextValue | null>(null);

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

let activeScrollLockCount = 0;
let previousBodyOverflow = "";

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

function useAlertDialogContext() {
  const context = useContext(AlertDialogContext);

  if (context === null) {
    throw new Error(
      "AlertDialog components must be rendered inside AlertDialog",
    );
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
  className?: string | undefined;
  ref?: React.Ref<HTMLElement> | undefined;
};

function cloneSlotElement(
  children: React.ReactNode,
  slotProps: SlotProps,
  onNode?: (node: HTMLElement | null) => void,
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

  if (slotProps.className !== undefined || childProps.className !== undefined) {
    mergedProps.className = cn(slotProps.className, childProps.className);
  }

  const slotRef = slotProps.ref;
  const childRef = childProps.ref;

  if (onNode !== undefined || (slotRef !== undefined && childRef !== undefined)) {
    mergedProps.ref = (node: HTMLElement | null) => {
      onNode?.(node);
      assignRef(childRef, node);
      assignRef(slotRef, node);
    };
  }

  return cloneElement(children, mergedProps);
}

function isDefaultPrevented(event: Event) {
  return event.defaultPrevented;
}

interface AlertDialogProps {
  children?: React.ReactNode;
  defaultOpen?: boolean | undefined;
  onOpenChange?: ((open: boolean) => void) | undefined;
  open?: boolean | undefined;
}

function AlertDialog({
  children,
  defaultOpen = false,
  onOpenChange,
  open: controlledOpen,
}: AlertDialogProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
  const cancelRef = useRef<HTMLElement | null>(null);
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

  const setCancelNode = useCallback((node: HTMLElement | null) => {
    cancelRef.current = node;
  }, []);

  return (
    <AlertDialogContext.Provider
      value={{
        cancelRef,
        descriptionId: `${id}-description`,
        open,
        setCancelNode,
        setOpen,
        titleId: `${id}-title`,
      }}
    >
      {children}
    </AlertDialogContext.Provider>
  );
}

interface AlertDialogTriggerProps extends React.ComponentProps<"button"> {
  asChild?: boolean | undefined;
}

function AlertDialogTrigger({
  asChild,
  children,
  onClick,
  ...props
}: AlertDialogTriggerProps) {
  const { open, setOpen } = useAlertDialogContext();

  const handleClick: React.MouseEventHandler<HTMLElement> = (event) => {
    onClick?.(event as React.MouseEvent<HTMLButtonElement>);

    if (!event.defaultPrevented) {
      setOpen(true);
    }
  };

  const triggerProps = {
    "aria-expanded": open,
    "aria-haspopup": "dialog" as const,
    "data-slot": "alert-dialog-trigger",
    "data-state": open ? "open" : "closed",
  };

  if (asChild) {
    return cloneSlotElement(children, {
      ...props,
      ...triggerProps,
      onClick: handleClick,
    });
  }

  return (
    <button
      onClick={handleClick}
      type="button"
      {...triggerProps}
      {...props}
    >
      {children}
    </button>
  );
}

interface AlertDialogContentProps extends React.ComponentProps<"div"> {
  onCloseAutoFocus?: ((event: Event) => void) | undefined;
  onEscapeKeyDown?: ((event: KeyboardEvent) => void) | undefined;
  onOpenAutoFocus?: ((event: Event) => void) | undefined;
}

function AlertDialogContent({
  className,
  onCloseAutoFocus,
  onEscapeKeyDown,
  onOpenAutoFocus,
  ref,
  ...props
}: AlertDialogContentProps) {
  const { cancelRef, descriptionId, open, setOpen, titleId } =
    useAlertDialogContext();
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

    const previouslyFocused =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const unlockScroll = lockBodyScroll();

    const openEvent = new Event("openAutoFocus", { cancelable: true });
    onOpenAutoFocusRef.current?.(openEvent);

    if (!openEvent.defaultPrevented && contentRef.current) {
      const initialTarget =
        cancelRef.current ??
        contentRef.current.querySelector<HTMLElement>(FOCUSABLE_SELECTOR) ??
        contentRef.current;
      initialTarget.focus({ preventScroll: true });
    }

    function handleKeyDown(event: KeyboardEvent) {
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
      document.removeEventListener("keydown", handleKeyDown);
      unlockScroll();

      const closeEvent = new Event("closeAutoFocus", { cancelable: true });
      onCloseAutoFocusRef.current?.(closeEvent);

      if (!closeEvent.defaultPrevented && previouslyFocused?.isConnected) {
        previouslyFocused.focus({ preventScroll: true });
      }
    };
  }, [cancelRef, open, setOpen]);

  if (!open || typeof document === "undefined") {
    return null;
  }

  return createPortal(
    <>
      <div
        aria-hidden="true"
        className="fixed inset-0 z-[70] bg-background/85 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0 motion-reduce:animate-none"
        data-slot="alert-dialog-overlay"
        data-state="open"
      />
      <div
        aria-describedby={descriptionId}
        aria-labelledby={titleId}
        aria-modal="true"
        className={cn(
          "fixed left-1/2 top-1/2 z-[70] grid max-h-[calc(100svh-2rem)] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 grid-cols-1 gap-4 overflow-y-auto rounded-2xl border bg-card p-5 text-card-foreground shadow-card-hover duration-200 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 motion-reduce:animate-none motion-reduce:duration-0",
          className,
        )}
        data-slot="alert-dialog-content"
        data-state="open"
        ref={(node) => {
          contentRef.current = node;
          assignRef(ref, node);
        }}
        role="alertdialog"
        tabIndex={-1}
        {...props}
      />
    </>,
    document.body,
  );
}

function AlertDialogHeader({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      className={cn("flex flex-col gap-2 text-left", className)}
      data-slot="alert-dialog-header"
      {...props}
    />
  );
}

function AlertDialogFooter({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "flex flex-col-reverse gap-2 sm:flex-row sm:justify-end",
        className,
      )}
      data-slot="alert-dialog-footer"
      {...props}
    />
  );
}

function AlertDialogTitle({ className, ...props }: React.ComponentProps<"h2">) {
  const { titleId } = useAlertDialogContext();

  return (
    <h2
      className={cn("text-base font-semibold", className)}
      data-slot="alert-dialog-title"
      id={titleId}
      {...props}
    />
  );
}

function AlertDialogDescription({
  className,
  ...props
}: React.ComponentProps<"p">) {
  const { descriptionId } = useAlertDialogContext();

  return (
    <p
      className={cn("text-sm leading-6 text-muted-foreground", className)}
      data-slot="alert-dialog-description"
      id={descriptionId}
      {...props}
    />
  );
}

interface AlertDialogActionProps extends React.ComponentProps<"button"> {
  asChild?: boolean | undefined;
}

function AlertDialogAction({
  asChild,
  children,
  className,
  onClick,
  type = "button",
  ...props
}: AlertDialogActionProps) {
  const { setOpen } = useAlertDialogContext();

  const handleClick: React.MouseEventHandler<HTMLElement> = (event) => {
    onClick?.(event as React.MouseEvent<HTMLButtonElement>);

    if (event.defaultPrevented) {
      return;
    }

    const isSubmitButton =
      event.currentTarget instanceof HTMLButtonElement &&
      event.currentTarget.type === "submit" &&
      event.currentTarget.form !== null;

    if (isSubmitButton) {
      window.setTimeout(() => {
        setOpen(false);
      }, 0);
    } else {
      setOpen(false);
    }
  };

  if (asChild) {
    return cloneSlotElement(children, {
      ...props,
      className: cn(buttonVariants(), className),
      "data-slot": "alert-dialog-action",
      onClick: handleClick,
    });
  }

  return (
    <button
      className={cn(buttonVariants(), className)}
      data-slot="alert-dialog-action"
      onClick={handleClick}
      type={type}
      {...props}
    >
      {children}
    </button>
  );
}

interface AlertDialogCancelProps extends React.ComponentProps<"button"> {
  asChild?: boolean | undefined;
}

function AlertDialogCancel({
  asChild,
  children,
  className,
  onClick,
  type = "button",
  ...props
}: AlertDialogCancelProps) {
  const { setCancelNode, setOpen } = useAlertDialogContext();

  const handleClick: React.MouseEventHandler<HTMLElement> = (event) => {
    onClick?.(event as React.MouseEvent<HTMLButtonElement>);

    if (!event.defaultPrevented) {
      setOpen(false);
    }
  };

  if (asChild) {
    return cloneSlotElement(
      children,
      {
        ...props,
        className: cn(buttonVariants({ variant: "outline" }), className),
        "data-slot": "alert-dialog-cancel",
        onClick: handleClick,
      },
      setCancelNode,
    );
  }

  return (
    <button
      className={cn(buttonVariants({ variant: "outline" }), className)}
      data-slot="alert-dialog-cancel"
      onClick={handleClick}
      type={type}
      {...props}
      ref={(node) => {
        setCancelNode(node);
        assignRef(props.ref, node);
      }}
    >
      {children}
    </button>
  );
}

export {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
};

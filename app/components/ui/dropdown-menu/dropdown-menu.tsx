import { Circle } from "lucide-react";
import {
  cloneElement,
  createContext,
  isValidElement,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type * as React from "react";
import { createPortal } from "react-dom";

import { cn } from "~/lib/utils";

interface DropdownMenuContextValue {
  contentId: string;
  open: boolean;
  setOpen: (nextOpen: boolean) => void;
  setTriggerNode: (node: HTMLElement | null) => void;
  triggerRef: React.RefObject<HTMLElement | null>;
}

const DropdownMenuContext = createContext<DropdownMenuContextValue | null>(null);

interface DropdownMenuRadioGroupContextValue {
  onValueChange?: ((value: string) => void) | undefined;
  value?: string | undefined;
}

const DropdownMenuRadioGroupContext =
  createContext<DropdownMenuRadioGroupContextValue | null>(null);

function useDropdownMenuContext() {
  const context = useContext(DropdownMenuContext);

  if (context === null) {
    throw new Error("DropdownMenu components must be rendered inside DropdownMenu");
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

interface DropdownMenuProps {
  children?: React.ReactNode;
  defaultOpen?: boolean | undefined;
  modal?: boolean | undefined;
  onOpenChange?: ((open: boolean) => void) | undefined;
  open?: boolean | undefined;
}

function DropdownMenu({
  children,
  defaultOpen = false,
  onOpenChange,
  open: controlledOpen,
}: DropdownMenuProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
  const triggerRef = useRef<HTMLElement | null>(null);
  const contentId = useId();
  const open = controlledOpen ?? uncontrolledOpen;

  const setOpen = useCallback(
    (nextOpen: boolean) => {
      if (!nextOpen && triggerRef.current !== null) {
        pointerDownHandledTriggers.delete(triggerRef.current);
      }

      if (controlledOpen === undefined) {
        setUncontrolledOpen(nextOpen);
      }

      onOpenChange?.(nextOpen);
    },
    [controlledOpen, onOpenChange],
  );

  const setTriggerNode = useCallback((node: HTMLElement | null) => {
    triggerRef.current = node;
  }, []);

  return (
    <DropdownMenuContext.Provider
      value={{ contentId, open, setOpen, setTriggerNode, triggerRef }}
    >
      {children}
    </DropdownMenuContext.Provider>
  );
}

interface DropdownMenuTriggerProps extends React.ComponentProps<"button"> {
  asChild?: boolean | undefined;
}

const pointerDownHandledTriggers = new WeakSet<EventTarget>();

function DropdownMenuTrigger({
  asChild,
  children,
  disabled,
  onClick,
  onKeyDown,
  onPointerDown,
  ...props
}: DropdownMenuTriggerProps) {
  const { contentId, open, setOpen, setTriggerNode } = useDropdownMenuContext();

  const handlePointerDown: React.PointerEventHandler<HTMLElement> = (event) => {
    onPointerDown?.(event as React.PointerEvent<HTMLButtonElement>);

    if (event.defaultPrevented || disabled) {
      return;
    }

    if (event.button === 0 && !event.ctrlKey) {
      const target = event.currentTarget;
      pointerDownHandledTriggers.add(target);
      const clearHandled = () => {
        window.setTimeout(() => {
          pointerDownHandledTriggers.delete(target);
        }, 0);
      };
      window.addEventListener("pointerup", clearHandled, { once: true });
      window.addEventListener("pointercancel", clearHandled, { once: true });
      setOpen(!open);
    }
  };

  const handleClick: React.MouseEventHandler<HTMLElement> = (event) => {
    onClick?.(event as React.MouseEvent<HTMLButtonElement>);

    if (pointerDownHandledTriggers.delete(event.currentTarget)) {
      return;
    }

    if (event.defaultPrevented || disabled) {
      return;
    }

    setOpen(!open);
  };

  const handleKeyDown: React.KeyboardEventHandler<HTMLElement> = (event) => {
    onKeyDown?.(event as React.KeyboardEvent<HTMLButtonElement>);

    if (event.defaultPrevented || disabled) {
      return;
    }

    if (event.key === "ArrowDown" || event.key === "Enter" || event.key === " ") {
      if (!open) {
        event.preventDefault();
        setOpen(true);
      }
    }
  };

  const triggerAriaProps = {
    "aria-controls": open ? contentId : undefined,
    "aria-expanded": open,
    "aria-haspopup": "menu" as const,
    "data-slot": "dropdown-menu-trigger",
    "data-state": open ? "open" : "closed",
  };

  if (asChild && isValidElement<Record<string, unknown>>(children)) {
    const isDisabled = disabled ?? Boolean(children.props.disabled);

    return cloneSlotElement(
      children,
      {
        ...props,
        ...triggerAriaProps,
        onClick: (event: React.MouseEvent<HTMLElement>) => {
          if (!isDisabled) {
            handleClick(event);
          }
        },
        onKeyDown: (event: React.KeyboardEvent<HTMLElement>) => {
          if (!isDisabled) {
            handleKeyDown(event);
          }
        },
        onPointerDown: (event: React.PointerEvent<HTMLElement>) => {
          if (!isDisabled) {
            handlePointerDown(event);
          }
        },
      },
      setTriggerNode,
    );
  }

  return (
    <button
      disabled={disabled}
      onClick={handleClick}
      onKeyDown={handleKeyDown}
      onPointerDown={handlePointerDown}
      {...triggerAriaProps}
      {...props}
      ref={(node) => {
        setTriggerNode(node);
        assignRef(props.ref, node);
      }}
      type="button"
    >
      {children}
    </button>
  );
}

interface DropdownMenuContentProps extends React.ComponentProps<"div"> {
  align?: "start" | "center" | "end" | undefined;
  avoidCollisions?: boolean | undefined;
  collisionPadding?: number | undefined;
  side?: "top" | "right" | "bottom" | "left" | undefined;
  sideOffset?: number | undefined;
}

function DropdownMenuContent({
  align = "center",
  avoidCollisions = true,
  className,
  collisionPadding = 8,
  onKeyDown,
  ref,
  side = "bottom",
  sideOffset = 8,
  style,
  ...props
}: DropdownMenuContentProps) {
  const { contentId, open, setOpen, triggerRef } = useDropdownMenuContext();
  const contentRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<{
    left: number;
    resolvedSide: "top" | "right" | "bottom" | "left";
    top: number;
  } | null>(null);

  useLayoutEffect(() => {
    if (!open) {
      return;
    }

    function updatePosition() {
      const trigger = triggerRef.current;
      const content = contentRef.current;

      if (!trigger || !content) {
        return;
      }

      const triggerRect = trigger.getBoundingClientRect();
      const contentRect = content.getBoundingClientRect();
      const viewportWidth = window.innerWidth;
      const viewportHeight = window.innerHeight;

      let resolvedSide = side;
      let top: number;
      let left: number;

      if (resolvedSide === "bottom" || resolvedSide === "top") {
        const bottomTop = triggerRect.bottom + sideOffset;
        const topTop = triggerRect.top - sideOffset - contentRect.height;

        if (
          avoidCollisions &&
          resolvedSide === "bottom" &&
          bottomTop + contentRect.height > viewportHeight - collisionPadding &&
          topTop >= collisionPadding
        ) {
          resolvedSide = "top";
        } else if (
          avoidCollisions &&
          resolvedSide === "top" &&
          topTop < collisionPadding &&
          bottomTop + contentRect.height <= viewportHeight - collisionPadding
        ) {
          resolvedSide = "bottom";
        }

        top = resolvedSide === "bottom" ? bottomTop : topTop;

        if (align === "start") {
          left = triggerRect.left;
        } else if (align === "end") {
          left = triggerRect.right - contentRect.width;
        } else {
          left = triggerRect.left + (triggerRect.width - contentRect.width) / 2;
        }
      } else {
        const rightLeft = triggerRect.right + sideOffset;
        const leftLeft = triggerRect.left - sideOffset - contentRect.width;

        if (
          avoidCollisions &&
          resolvedSide === "right" &&
          rightLeft + contentRect.width > viewportWidth - collisionPadding &&
          leftLeft >= collisionPadding
        ) {
          resolvedSide = "left";
        } else if (
          avoidCollisions &&
          resolvedSide === "left" &&
          leftLeft < collisionPadding &&
          rightLeft + contentRect.width <= viewportWidth - collisionPadding
        ) {
          resolvedSide = "right";
        }

        left = resolvedSide === "right" ? rightLeft : leftLeft;

        if (align === "start") {
          top = triggerRect.top;
        } else if (align === "end") {
          top = triggerRect.bottom - contentRect.height;
        } else {
          top = triggerRect.top + (triggerRect.height - contentRect.height) / 2;
        }
      }

      if (avoidCollisions) {
        left = Math.max(
          collisionPadding,
          Math.min(left, viewportWidth - contentRect.width - collisionPadding),
        );
        top = Math.max(
          collisionPadding,
          Math.min(top, viewportHeight - contentRect.height - collisionPadding),
        );
      }

      setCoords({ left, resolvedSide, top });
    }

    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);

    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [align, avoidCollisions, collisionPadding, open, side, sideOffset, triggerRef]);

  useEffect(() => {
    if (!open) {
      return;
    }

    contentRef.current?.focus({ preventScroll: true });

    function handlePointerDown(event: PointerEvent) {
      const target = event.target as Node | null;

      if (
        target !== null &&
        !contentRef.current?.contains(target) &&
        !triggerRef.current?.contains(target)
      ) {
        setOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        setOpen(false);
        triggerRef.current?.focus();
      } else if (event.key === "Tab") {
        setOpen(false);
      }
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown, true);

    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [open, setOpen, triggerRef]);

  if (!open || typeof document === "undefined") {
    return null;
  }

  function handleMenuKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    onKeyDown?.(event);

    if (event.defaultPrevented) {
      return;
    }

    const items = Array.from(
      contentRef.current?.querySelectorAll<HTMLElement>(
        '[role="menuitem"]:not([data-disabled]), [role="menuitemradio"]:not([data-disabled])',
      ) ?? [],
    );

    if (items.length === 0) {
      return;
    }

    const currentIndex = items.indexOf(document.activeElement as HTMLElement);

    if (event.key === "ArrowDown") {
      event.preventDefault();
      const nextIndex = currentIndex < 0 ? 0 : (currentIndex + 1) % items.length;
      items[nextIndex]?.focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      const nextIndex =
        currentIndex <= 0 ? items.length - 1 : currentIndex - 1;
      items[nextIndex]?.focus();
    } else if (event.key === "Home") {
      event.preventDefault();
      items[0]?.focus();
    } else if (event.key === "End") {
      event.preventDefault();
      items[items.length - 1]?.focus();
    }
  }

  return createPortal(
    <div
      className={cn(
        "fixed z-[80] min-w-40 overflow-hidden rounded-xl border bg-popover p-1 text-popover-foreground shadow-card-hover data-[side=bottom]:animate-in data-[side=bottom]:slide-in-from-top-1 data-[side=left]:animate-in data-[side=left]:slide-in-from-right-1 data-[side=right]:animate-in data-[side=right]:slide-in-from-left-1 data-[side=top]:animate-in data-[side=top]:slide-in-from-bottom-1 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95",
        className,
      )}
      data-side={coords?.resolvedSide ?? side}
      data-slot="dropdown-menu-content"
      data-state="open"
      id={contentId}
      onKeyDown={handleMenuKeyDown}
      ref={(node) => {
        contentRef.current = node;
        assignRef(ref, node);
      }}
      role="menu"
      style={{
        left: coords?.left ?? 0,
        top: coords?.top ?? 0,
        ...style,
      }}
      tabIndex={-1}
      {...props}
    />,
    document.body,
  );
}

function DropdownMenuGroup({ ...props }: React.ComponentProps<"div">) {
  return <div data-slot="dropdown-menu-group" role="group" {...props} />;
}

interface DropdownMenuItemProps
  extends Omit<React.ComponentProps<"div">, "onSelect"> {
  disabled?: boolean | undefined;
  inset?: boolean | undefined;
  onSelect?: ((event: Event) => void) | undefined;
  variant?: "default" | "destructive" | undefined;
}

function DropdownMenuItem({
  className,
  disabled,
  inset,
  onClick,
  onKeyDown,
  onMouseEnter,
  onSelect,
  variant = "default",
  ...props
}: DropdownMenuItemProps) {
  const { setOpen } = useDropdownMenuContext();

  function activate() {
    if (disabled) {
      return;
    }

    const selectEvent = new Event("select", { cancelable: true });
    onSelect?.(selectEvent);

    if (!selectEvent.defaultPrevented) {
      setOpen(false);
    }
  }

  return (
    <div
      aria-disabled={disabled ? true : undefined}
      className={cn(
        "relative flex min-h-9 cursor-default select-none items-center gap-2 rounded-lg px-3 py-2 text-sm outline-hidden transition-[background-color,color] duration-150 ease-out focus:bg-surface focus:text-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50 [&_[data-icon]]:size-4 [&_svg]:pointer-events-none [&_svg]:shrink-0",
        inset && "pl-8",
        variant === "destructive" &&
          "text-destructive focus:bg-destructive/10 focus:text-destructive",
        className,
      )}
      data-disabled={disabled ? "" : undefined}
      data-slot="dropdown-menu-item"
      data-variant={variant}
      onClick={(event) => {
        onClick?.(event);

        if (!event.defaultPrevented) {
          activate();
        }
      }}
      onKeyDown={(event) => {
        onKeyDown?.(event);

        if (event.defaultPrevented || disabled) {
          return;
        }

        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          activate();
        }
      }}
      onMouseEnter={(event) => {
        onMouseEnter?.(event);

        if (!disabled) {
          event.currentTarget.focus({ preventScroll: true });
        }
      }}
      role="menuitem"
      tabIndex={disabled ? undefined : -1}
      {...props}
    />
  );
}

interface DropdownMenuRadioGroupProps extends React.ComponentProps<"div"> {
  onValueChange?: ((value: string) => void) | undefined;
  value?: string | undefined;
}

function DropdownMenuRadioGroup({
  onValueChange,
  value,
  ...props
}: DropdownMenuRadioGroupProps) {
  return (
    <DropdownMenuRadioGroupContext.Provider value={{ onValueChange, value }}>
      <div data-slot="dropdown-menu-radio-group" role="group" {...props} />
    </DropdownMenuRadioGroupContext.Provider>
  );
}

interface DropdownMenuRadioItemProps
  extends Omit<React.ComponentProps<"div">, "onSelect"> {
  disabled?: boolean | undefined;
  onSelect?: ((event: Event) => void) | undefined;
  value: string;
}

function DropdownMenuRadioItem({
  children,
  className,
  disabled,
  onClick,
  onKeyDown,
  onMouseEnter,
  onSelect,
  value,
  ...props
}: DropdownMenuRadioItemProps) {
  const { setOpen } = useDropdownMenuContext();
  const radioGroup = useContext(DropdownMenuRadioGroupContext);
  const checked = radioGroup?.value === value;

  function activate() {
    if (disabled) {
      return;
    }

    radioGroup?.onValueChange?.(value);
    const selectEvent = new Event("select", { cancelable: true });
    onSelect?.(selectEvent);

    if (!selectEvent.defaultPrevented) {
      setOpen(false);
    }
  }

  return (
    <div
      aria-checked={checked}
      aria-disabled={disabled ? true : undefined}
      className={cn(
        "relative flex min-h-9 cursor-default select-none items-center gap-2 rounded-lg py-2 pr-3 pl-8 text-sm outline-hidden transition-[background-color,color] duration-150 ease-out focus:bg-surface focus:text-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0",
        className,
      )}
      data-disabled={disabled ? "" : undefined}
      data-slot="dropdown-menu-radio-item"
      data-state={checked ? "checked" : "unchecked"}
      onClick={(event) => {
        onClick?.(event);

        if (!event.defaultPrevented) {
          activate();
        }
      }}
      onKeyDown={(event) => {
        onKeyDown?.(event);

        if (event.defaultPrevented || disabled) {
          return;
        }

        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          activate();
        }
      }}
      onMouseEnter={(event) => {
        onMouseEnter?.(event);

        if (!disabled) {
          event.currentTarget.focus({ preventScroll: true });
        }
      }}
      role="menuitemradio"
      tabIndex={disabled ? undefined : -1}
      {...props}
    >
      <span className="pointer-events-none absolute left-3 flex size-3.5 items-center justify-center">
        {checked ? <Circle className="size-2 fill-current" /> : null}
      </span>
      {children}
    </div>
  );
}

function DropdownMenuLabel({
  className,
  inset,
  ...props
}: React.ComponentProps<"div"> & {
  inset?: boolean | undefined;
}) {
  return (
    <div
      className={cn(
        "px-3 py-2 text-xs font-semibold text-muted-foreground",
        inset && "pl-8",
        className,
      )}
      data-slot="dropdown-menu-label"
      {...props}
    />
  );
}

function DropdownMenuSeparator({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      className={cn("-mx-1 my-1 h-px bg-border", className)}
      data-slot="dropdown-menu-separator"
      role="separator"
      {...props}
    />
  );
}

export {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
};

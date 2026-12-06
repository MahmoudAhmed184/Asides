import { Check, ChevronDown } from "lucide-react";
import {
  Children,
  isValidElement,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type * as React from "react";
import { createPortal } from "react-dom";

import { useHydrated } from "~/hooks/use-hydrated";
import { cn } from "~/lib/utils";

interface SelectProps {
  "aria-describedby"?: string | undefined;
  "aria-invalid"?: boolean | "true" | "false" | undefined;
  "aria-label"?: string | undefined;
  "aria-labelledby"?: string | undefined;
  children: React.ReactNode;
  className?: string | undefined;
  defaultValue?: string | number | undefined;
  disabled?: boolean | undefined;
  form?: string | undefined;
  id?: string | undefined;
  name?: string | undefined;
  onValueChange?: ((value: string) => void) | undefined;
  required?: boolean | undefined;
  value?: string | number | undefined;
}

interface ParsedOption {
  disabled: boolean;
  key: React.Key;
  label: React.ReactNode;
  value: string;
}

interface PopupPosition {
  left: number;
  maxHeight: number;
  minWidth: number;
  top: number;
}

const SELECT_OPEN_EVENT = "asides:select-open";
const SIDE_OFFSET = 6;
const VIEWPORT_PADDING = 8;

/**
 * App-styled select that keeps keyboard navigation, focus management, and
 * native form submission semantics while avoiding platform-specific popups.
 */
function Select({
  children,
  className,
  defaultValue,
  disabled,
  form,
  id,
  name,
  onValueChange,
  required,
  value,
  ...triggerProps
}: SelectProps) {
  const options = parseOptions(children);
  const initialValue =
    value === undefined ? String(defaultValue ?? "") : String(value);
  const [uncontrolledValue, setUncontrolledValue] = useState(initialValue);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [position, setPosition] = useState<PopupPosition | null>(null);
  const instanceId = useId();
  const listboxId = `${instanceId}-listbox`;
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const optionRefs = useRef<(HTMLDivElement | null)[]>([]);
  const hydrated = useHydrated();
  const selectedValue = value === undefined ? uncontrolledValue : String(value);
  const selectedOption = options.find((option) => option.value === selectedValue);
  const placeholder = options.find((option) => option.value === "")?.label;
  const displayLabel = selectedOption?.label ?? placeholder;
  const isPlaceholder = selectedValue === "";

  function closeMenu(restoreFocus = false) {
    setOpen(false);
    setActiveIndex(-1);

    if (restoreFocus) {
      triggerRef.current?.focus();
    }
  }

  function openMenu(initialActiveIndex?: number) {
    if (disabled) {
      return;
    }

    document.dispatchEvent(
      new CustomEvent(SELECT_OPEN_EVENT, { detail: instanceId }),
    );
    setOpen(true);

    if (initialActiveIndex !== undefined) {
      setActiveIndex(initialActiveIndex);
      return;
    }

    const selectedIndex = options.findIndex(
      (option) => !option.disabled && option.value === selectedValue,
    );
    const firstEnabledIndex = options.findIndex((option) => !option.disabled);
    setActiveIndex(selectedIndex >= 0 ? selectedIndex : firstEnabledIndex);
  }

  function handleValueChange(nextValue: string) {
    if (value === undefined) {
      setUncontrolledValue(nextValue);
    }

    onValueChange?.(nextValue);
  }

  function selectOption(nextValue: string) {
    handleValueChange(nextValue);
    closeMenu(true);
  }

  useEffect(() => {
    function closeWhenAnotherSelectOpens(event: Event) {
      if (event instanceof CustomEvent && event.detail !== instanceId) {
        setOpen(false);
        setActiveIndex(-1);
      }
    }

    document.addEventListener(SELECT_OPEN_EVENT, closeWhenAnotherSelectOpens);

    return () => {
      document.removeEventListener(
        SELECT_OPEN_EVENT,
        closeWhenAnotherSelectOpens,
      );
    };
  }, [instanceId]);

  useLayoutEffect(() => {
    if (!open) {
      return;
    }

    function updatePosition() {
      const trigger = triggerRef.current;

      if (!trigger) {
        return;
      }

      const rect = trigger.getBoundingClientRect();
      const viewportHeight = window.innerHeight;
      const viewportWidth = window.innerWidth;
      const spaceBelow = viewportHeight - rect.bottom - SIDE_OFFSET - VIEWPORT_PADDING;
      const spaceAbove = rect.top - SIDE_OFFSET - VIEWPORT_PADDING;
      const optionHeight = viewportWidth < 640 ? 44 : 36;
      const maxMenuHeight = viewportWidth < 640 ? 360 : 320;
      const estimatedHeight = Math.min(
        maxMenuHeight,
        options.length * optionHeight + 16,
      );
      const openAbove = spaceBelow < estimatedHeight && spaceAbove > spaceBelow;
      const availableSpace = openAbove ? spaceAbove : spaceBelow;
      const maxHeight = Math.min(maxMenuHeight, Math.max(48, availableSpace));
      const top = openAbove
        ? Math.max(VIEWPORT_PADDING, rect.top - SIDE_OFFSET - Math.min(estimatedHeight, maxHeight))
        : rect.bottom + SIDE_OFFSET;
      const minWidth = rect.width;
      const left = Math.max(
        VIEWPORT_PADDING,
        Math.min(rect.left, viewportWidth - minWidth - VIEWPORT_PADDING),
      );

      setPosition({ left, maxHeight, minWidth, top });
    }

    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);

    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [open, options.length]);

  useEffect(() => {
    if (!open) {
      return;
    }

    function handlePointerDown(event: PointerEvent) {
      const target = event.target as Node | null;

      if (
        target !== null &&
        !triggerRef.current?.contains(target) &&
        !contentRef.current?.contains(target)
      ) {
        closeMenu(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        closeMenu(true);
      } else if (event.key === "Tab") {
        closeMenu(false);
      }
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown, true);

    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open || activeIndex < 0) {
      return;
    }

    const activeElement = optionRefs.current[activeIndex];
    if (typeof activeElement?.scrollIntoView === "function") {
      activeElement.scrollIntoView({ block: "nearest" });
    }
  }, [open, activeIndex]);

  function findNextEnabledIndex(startIndex: number, direction: 1 | -1) {
    if (options.length === 0) {
      return -1;
    }

    let index = startIndex;
    let remaining = options.length;

    while (remaining > 0) {
      remaining -= 1;
      index = (index + direction + options.length) % options.length;

      if (!options[index]?.disabled) {
        return index;
      }
    }

    return -1;
  }

  function handleTriggerKeyDown(event: React.KeyboardEvent<HTMLButtonElement>) {
    if (disabled) {
      return;
    }

    if (event.key === "ArrowDown") {
      event.preventDefault();

      if (!open) {
        openMenu();
      } else {
        setActiveIndex((current) => findNextEnabledIndex(current, 1));
      }
    } else if (event.key === "ArrowUp") {
      event.preventDefault();

      if (!open) {
        openMenu();
      } else {
        setActiveIndex((current) =>
          findNextEnabledIndex(current < 0 ? 0 : current, -1),
        );
      }
    } else if (event.key === "Home" && open) {
      event.preventDefault();
      setActiveIndex(options.findIndex((option) => !option.disabled));
    } else if (event.key === "End" && open) {
      event.preventDefault();

      for (let index = options.length - 1; index >= 0; index -= 1) {
        if (!options[index]?.disabled) {
          setActiveIndex(index);
          break;
        }
      }
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();

      if (!open) {
        openMenu();
      } else {
        const activeOption = options[activeIndex];

        if (activeOption && !activeOption.disabled) {
          selectOption(activeOption.value);
        } else {
          closeMenu(true);
        }
      }
    }
  }

  const optionElements = options.map((option) => (
    <option disabled={option.disabled} key={option.key} value={option.value}>
      {option.label}
    </option>
  ));

  if (!hydrated) {
    return (
      <NativeSelectShell
        aria-describedby={triggerProps["aria-describedby"]}
        aria-invalid={triggerProps["aria-invalid"]}
        aria-label={triggerProps["aria-label"]}
        aria-labelledby={triggerProps["aria-labelledby"]}
        className={className}
        disabled={disabled}
        form={form}
        id={id}
        name={name}
        onChange={(event) => {
          handleValueChange(event.currentTarget.value);
        }}
        required={required}
        value={selectedValue}
      >
        {optionElements}
      </NativeSelectShell>
    );
  }

  return (
    <>
      <select
        disabled={disabled}
        form={form}
        hidden
        name={name}
        onChange={(event) => {
          handleValueChange(event.currentTarget.value);
        }}
        onInvalid={(event) => {
          event.preventDefault();
          triggerRef.current?.focus();
        }}
        required={required}
        value={selectedValue}
      >
        {optionElements}
      </select>

      <button
        aria-activedescendant={
          open && activeIndex >= 0
            ? `${instanceId}-option-${String(activeIndex)}`
            : undefined
        }
        aria-controls={open ? listboxId : undefined}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-required={required ? true : undefined}
        className={cn(
          "group pointer-events-auto flex h-11 w-full min-w-0 items-center justify-between gap-3 rounded-xl border border-input bg-card px-3 py-2 text-left text-base outline-hidden transition-[border-color,box-shadow,background-color] duration-200 ease-out hover:bg-surface focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 data-[placeholder]:text-muted-foreground aria-invalid:border-destructive aria-invalid:ring-destructive/20 motion-reduce:transition-none motion-reduce:duration-0 sm:h-10 sm:text-sm",
          className,
        )}
        data-placeholder={isPlaceholder ? "" : undefined}
        data-slot="select-trigger"
        data-state={open ? "open" : "closed"}
        disabled={disabled}
        id={id}
        onClick={() => {
          if (open) {
            closeMenu(false);
          } else {
            openMenu();
          }
        }}
        onKeyDown={handleTriggerKeyDown}
        ref={triggerRef}
        role="combobox"
        type="button"
        {...triggerProps}
      >
        <span className="truncate">{displayLabel}</span>
        <ChevronDown
          aria-hidden="true"
          className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-data-[state=open]:rotate-180 motion-reduce:transition-none motion-reduce:transform-none motion-reduce:duration-0"
        />
      </button>

      {open && typeof document !== "undefined"
        ? createPortal(
            <div
              className="fixed z-[80] overflow-y-auto rounded-xl border bg-popover p-1.5 text-popover-foreground shadow-card-hover data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 motion-reduce:animate-none motion-reduce:transition-none motion-reduce:duration-0"
              data-slot="select-content"
              data-state="open"
              id={listboxId}
              ref={contentRef}
              role="listbox"
              style={
                position
                  ? {
                      left: position.left,
                      maxHeight: position.maxHeight,
                      minWidth: position.minWidth,
                      top: position.top,
                    }
                  : undefined
              }
            >
              {options.map((option, index) => {
                const isSelected = option.value === selectedValue;
                const isHighlighted = index === activeIndex;

                return (
                  <div
                    aria-disabled={option.disabled || undefined}
                    aria-selected={isSelected}
                    className="relative flex min-h-11 w-full cursor-pointer select-none items-center rounded-lg py-2 pl-3 pr-9 text-sm outline-hidden transition-colors hover:bg-primary/10 hover:text-primary data-[disabled]:pointer-events-none data-[disabled]:opacity-50 data-[highlighted]:bg-primary/10 data-[highlighted]:text-primary motion-reduce:transition-none sm:min-h-9"
                    data-disabled={option.disabled ? "" : undefined}
                    data-highlighted={isHighlighted ? "" : undefined}
                    data-state={isSelected ? "checked" : "unchecked"}
                    id={`${instanceId}-option-${String(index)}`}
                    key={option.key}
                    onClick={() => {
                      if (!option.disabled) {
                        selectOption(option.value);
                      }
                    }}
                    onMouseEnter={() => {
                      if (!option.disabled) {
                        setActiveIndex(index);
                      }
                    }}
                    ref={(node) => {
                      optionRefs.current[index] = node;
                    }}
                    role="option"
                  >
                    <span>{option.label}</span>
                    {isSelected ? (
                      <span className="absolute right-3 inline-flex items-center justify-center text-primary">
                        <Check aria-hidden="true" className="size-4" />
                      </span>
                    ) : null}
                  </div>
                );
              })}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

function NativeSelectShell({
  className,
  "data-placeholder": dataPlaceholder,
  ...props
}: React.ComponentProps<"select"> & {
  "data-placeholder"?: string | undefined;
  "data-slot"?: string;
}) {
  const placeholderAttr =
    dataPlaceholder ?? (props.value === "" ? "" : undefined);

  return (
    <div className="relative w-full">
      <select
        className={cn(
          "flex h-11 w-full min-w-0 appearance-none rounded-xl border border-input bg-card px-3 py-2 pr-9 text-base outline-hidden transition-[border-color,box-shadow,background-color] duration-200 ease-out hover:bg-surface focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 data-[placeholder]:text-muted-foreground aria-invalid:border-destructive aria-invalid:ring-destructive/20 motion-reduce:transition-none motion-reduce:duration-0 sm:h-10 sm:text-sm",
          className,
        )}
        data-placeholder={placeholderAttr}
        {...props}
      />
      <ChevronDown
        aria-hidden="true"
        className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
      />
    </div>
  );
}

function NativeSelect({ className, ...props }: React.ComponentProps<"select">) {
  return (
    <NativeSelectShell
      className={className}
      data-slot="native-select"
      {...props}
    />
  );
}

function parseOptions(children: React.ReactNode): ParsedOption[] {
  return Children.toArray(children).flatMap((child, index) => {
    if (!isValidElement<React.ComponentProps<"option">>(child)) {
      return [];
    }

    return [
      {
        disabled: child.props.disabled ?? false,
        key: child.key ?? index,
        label: child.props.children,
        value: String(child.props.value ?? ""),
      },
    ];
  });
}

export { NativeSelect, Select };

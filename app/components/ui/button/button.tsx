import {
  cloneElement,
  isValidElement,
  type CSSProperties,
  type ReactElement,
  type Ref,
} from "react";
import type * as React from "react";
import type { VariantProps } from "class-variance-authority";

import { buttonVariants } from "~/components/ui/button/button-variants";
import { cn } from "~/lib/utils";

interface ButtonProps
  extends React.ComponentProps<"button">,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export function Button({
  className,
  variant,
  size,
  asChild = false,
  children,
  ...props
}: ButtonProps) {
  const mergedClassName = cn(buttonVariants({ variant, size, className }));

  if (asChild) {
    return cloneSlotElement(children, {
      ...props,
      className: mergedClassName,
      "data-slot": "button",
    });
  }

  return (
    <button
      className={mergedClassName}
      data-slot="button"
      {...props}
    >
      {children}
    </button>
  );
}

type SlotProps = Record<string, unknown> & {
  className?: string | undefined;
  ref?: Ref<unknown> | undefined;
  style?: CSSProperties | undefined;
};

function cloneSlotElement(
  children: React.ReactNode,
  slotProps: SlotProps,
): ReactElement | null {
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
      isEventHandlerProp(key) &&
      typeof slotValue === "function" &&
      typeof childValue === "function"
    ) {
      mergedProps[key] = (...args: unknown[]) => {
        (childValue as (...callArgs: unknown[]) => void)(...args);
        (slotValue as (...callArgs: unknown[]) => void)(...args);
      };
    }
  }

  if (slotProps.style !== undefined || childProps.style !== undefined) {
    mergedProps.style = {
      ...slotProps.style,
      ...childProps.style,
    };
  }

  const slotRef = slotProps.ref;
  const childRef = childProps.ref;

  if (slotRef !== undefined && childRef !== undefined) {
    mergedProps.ref = composeRefs(childRef, slotRef);
  }

  mergedProps.className = cn(slotProps.className, childProps.className);
  mergedProps["data-slot"] = "button";

  return cloneElement(children, mergedProps);
}

function isEventHandlerProp(key: string) {
  return /^on[A-Z]/.test(key);
}

function composeRefs<T>(first: Ref<T>, second: Ref<T>): Ref<T> {
  return (node) => {
    assignRef(first, node);
    assignRef(second, node);
  };
}

function assignRef<T>(ref: Ref<T> | undefined, value: T | null) {
  if (ref === undefined || ref === null) {
    return;
  }

  if (typeof ref === "function") {
    ref(value);
    return;
  }

  (ref as { current: T | null }).current = value;
}

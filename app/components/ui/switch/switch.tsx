import { useState, type ComponentProps } from "react";

import { cn } from "~/lib/utils";

interface SwitchProps
  extends Omit<ComponentProps<"button">, "onChange" | "value"> {
  checked?: boolean | undefined;
  defaultChecked?: boolean | undefined;
  name?: string | undefined;
  onCheckedChange?: ((checked: boolean) => void) | undefined;
  required?: boolean | undefined;
  value?: string | undefined;
}

function Switch({
  checked,
  className,
  defaultChecked = false,
  disabled,
  name,
  onCheckedChange,
  onClick,
  required,
  value = "on",
  ...props
}: SwitchProps) {
  const [uncontrolledChecked, setUncontrolledChecked] =
    useState(defaultChecked);
  const isControlled = checked !== undefined;
  const isChecked = isControlled ? checked : uncontrolledChecked;
  const state = isChecked ? "checked" : "unchecked";

  return (
    <>
      <button
        aria-checked={isChecked}
        aria-required={required === true ? true : undefined}
        className={cn(
          "peer inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border border-transparent bg-input shadow-inner outline-hidden transition-[background-color,box-shadow] duration-200 ease-out focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-60 data-[state=checked]:bg-primary motion-reduce:transition-none",
          className,
        )}
        data-slot="switch"
        data-state={state}
        disabled={disabled}
        onClick={(event) => {
          onClick?.(event);

          if (event.defaultPrevented || disabled === true) {
            return;
          }

          const nextChecked = !isChecked;

          if (!isControlled) {
            setUncontrolledChecked(nextChecked);
          }

          onCheckedChange?.(nextChecked);
        }}
        role="switch"
        type="button"
        {...props}
      >
        <span
          className="pointer-events-none block size-5 rounded-full bg-card shadow-sm ring-0 transition-transform duration-200 ease-out data-[state=checked]:translate-x-[1.375rem] data-[state=unchecked]:translate-x-[0.125rem] motion-reduce:transition-none"
          data-slot="switch-thumb"
          data-state={state}
        />
      </button>
      {name === undefined ? null : (
        <input
          aria-hidden="true"
          checked={isChecked}
          disabled={disabled}
          name={name}
          onChange={() => undefined}
          required={required}
          style={{
            border: 0,
            clipPath: "inset(50%)",
            height: 1,
            margin: -1,
            overflow: "hidden",
            padding: 0,
            position: "absolute",
            whiteSpace: "nowrap",
            width: 1,
          }}
          tabIndex={-1}
          type="checkbox"
          value={value}
        />
      )}
    </>
  );
}

export { Switch };

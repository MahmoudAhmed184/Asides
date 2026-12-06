import { useEffect } from "react";
import { Toaster as Sonner, type ToasterProps } from "sonner";

import { cn } from "~/lib/utils";

const TOASTER_READY_EVENT = "asides:toaster-ready";
const TOASTER_READY_KEY = Symbol.for("asides.toasterReady");

const toastIconProps = {
  "aria-hidden": true,
  fill: "none",
  height: 18,
  stroke: "currentColor",
  strokeLinecap: "round",
  strokeLinejoin: "round",
  strokeWidth: 2.5,
  viewBox: "0 0 24 24",
  width: 18,
} as const;

const alertIcon = (
  <svg {...toastIconProps}>
    <circle cx="12" cy="12" r="10" />
    <line x1="12" x2="12" y1="8" y2="12" />
    <line x1="12" x2="12.01" y1="16" y2="16" />
  </svg>
);

const toastIcons: ToasterProps["icons"] = {
  error: alertIcon,
  info: (
    <svg {...toastIconProps}>
      <circle cx="12" cy="12" r="10" />
      <path d="M12 16v-4" />
      <path d="M12 8h.01" />
    </svg>
  ),
  loading: (
    <svg
      {...toastIconProps}
      className="animate-spin motion-reduce:animate-none"
    >
      <path d="M21 12a9 9 0 1 1-6.219-8.56" />
    </svg>
  ),
  success: (
    <svg {...toastIconProps}>
      <circle cx="12" cy="12" r="10" />
      <path d="m16 9-5.5 5.5L8 12" />
    </svg>
  ),
  warning: alertIcon,
};

const toastClassNames: NonNullable<
  NonNullable<ToasterProps["toastOptions"]>["classNames"]
> = {
  actionButton: "app-toast-action",
  cancelButton: "app-toast-cancel",
  content: "app-toast-content",
  description: "app-toast-description",
  icon: "app-toast-icon",
  title: "app-toast-title",
  toast: "app-toast",
};

function Toaster({
  className,
  duration = 2600,
  gap = 10,
  icons,
  mobileOffset = { bottom: "100px", left: "16px", right: "16px" },
  offset = { bottom: "100px" },
  position = "bottom-center",
  richColors = false,
  swipeDirections = ["bottom", "left", "right"],
  theme = "dark",
  toastOptions,
  ...props
}: ToasterProps) {
  useEffect(() => {
    const globals = globalThis as Record<symbol, boolean | undefined>;
    globals[TOASTER_READY_KEY] = true;

    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event(TOASTER_READY_EVENT));
    }

    return () => {
      globals[TOASTER_READY_KEY] = false;
    };
  }, []);

  return (
    <Sonner
      className={cn("toaster group", className)}
      duration={duration}
      gap={gap}
      icons={{ ...toastIcons, ...icons }}
      mobileOffset={mobileOffset}
      offset={offset}
      position={position}
      richColors={richColors}
      swipeDirections={swipeDirections}
      theme={theme}
      toastOptions={{
        ...toastOptions,
        classNames: {
          ...toastClassNames,
          ...toastOptions?.classNames,
        },
      }}
      {...props}
    />
  );
}

export { Toaster };

import type { LucideIcon } from "lucide-react";
import * as React from "react";
import { Link } from "react-router";

import { cn } from "~/lib/utils";

export interface FloatingPillNavItem {
  value: string;
  label: string;
  to: string;
  icon: LucideIcon;
  hasIndicator?: boolean | undefined;
}

interface FloatingPillNavProps {
  items: readonly FloatingPillNavItem[];
  activeValue: string;
  ariaLabel?: string | undefined;
  className?: string | undefined;
  pendingValue?: string | undefined;
}

const useIsomorphicLayoutEffect =
  typeof window === "undefined" ? React.useEffect : React.useLayoutEffect;

export function FloatingPillNav({
  items,
  activeValue,
  ariaLabel = "Primary navigation",
  className,
  pendingValue,
}: FloatingPillNavProps) {
  const navRef = React.useRef<HTMLElement | null>(null);
  const itemRefs = React.useRef(new Map<string, HTMLAnchorElement>());
  const [capsuleStyle, setCapsuleStyle] = React.useState<React.CSSProperties>();
  const capsuleValue = pendingValue ?? activeValue;

  useIsomorphicLayoutEffect(() => {
    let cancelled = false;

    function repositionCapsule() {
      if (cancelled) {
        return;
      }

      const nav = navRef.current;
      const activeItem = itemRefs.current.get(capsuleValue);

      if (!nav || !activeItem) {
        return;
      }

      const navRect = nav.getBoundingClientRect();
      const itemRect = activeItem.getBoundingClientRect();

      setCapsuleStyle({
        height: itemRect.height,
        left: itemRect.left - navRect.left - nav.clientLeft,
        top: itemRect.top - navRect.top - nav.clientTop,
        width: itemRect.width,
      });
    }

    repositionCapsule();
    window.addEventListener("resize", repositionCapsule);

    const resizeObserver =
      typeof ResizeObserver === "function"
        ? new ResizeObserver(repositionCapsule)
        : undefined;

    if (resizeObserver && navRef.current) {
      resizeObserver.observe(navRef.current);
      const activeItem = itemRefs.current.get(capsuleValue);
      if (activeItem) {
        resizeObserver.observe(activeItem);
      }
    }

    const doc: Partial<Document> = document;
    const fontSet: Partial<FontFaceSet> | undefined = doc.fonts;

    if (fontSet?.ready !== undefined) {
      void fontSet.ready.then(repositionCapsule);
    }

    return () => {
      cancelled = true;
      window.removeEventListener("resize", repositionCapsule);
      resizeObserver?.disconnect();
    };
  }, [capsuleValue, items]);

  return (
    <nav
      aria-label={ariaLabel}
      className={cn(
        "fixed inset-x-2 bottom-[calc(1.25rem+env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-[35rem] items-center justify-between gap-1 rounded-full border border-border-strong/70 bg-card p-1.5 shadow-navbar min-[360px]:inset-x-4 sm:bottom-6 sm:max-w-[46rem]",
        className,
      )}
      data-active-value={activeValue}
      data-slot="floating-pill-nav"
      ref={navRef}
    >
      <span
        aria-hidden="true"
        className={cn(
          "absolute rounded-full bg-primary transition-[height,left,top,width] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
          capsuleStyle === undefined && "hidden",
        )}
        data-slot="floating-pill-nav-capsule"
        style={capsuleStyle}
      />

      {items.map((item) => {
        const isActive = item.value === activeValue;
        const isCapsuleTarget = item.value === capsuleValue;
        const isPending = item.value === pendingValue;
        const Icon = item.icon;

        return (
          <Link
            aria-current={isActive ? "page" : undefined}
            aria-label={item.label}
            className={cn(
              "relative z-10 inline-flex h-11 min-w-11 flex-1 items-center justify-center gap-1.5 rounded-full px-1 text-xs font-semibold leading-none text-muted-foreground outline-hidden transition-[background-color,color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card sm:h-10 sm:flex-auto sm:px-2.5 md:gap-2 md:px-3 md:text-sm",
              isCapsuleTarget &&
                "text-primary-foreground hover:text-primary-foreground",
              isCapsuleTarget && capsuleStyle === undefined && "bg-primary",
              isPending && !isCapsuleTarget && "text-foreground",
            )}
            data-active={isActive ? "" : undefined}
            data-pending={isPending ? "" : undefined}
            data-slot="floating-pill-nav-link"
            key={item.value}
            prefetch="intent"
            ref={(node) => {
              if (node) {
                itemRefs.current.set(item.value, node);
              } else {
                itemRefs.current.delete(item.value);
              }
            }}
            to={item.to}
          >
            {isPending && !isActive ? (
              <span
                aria-hidden="true"
                className="absolute bottom-1.5 left-1/2 size-1 -translate-x-1/2 rounded-full bg-primary-foreground"
              />
            ) : null}
            <span className="relative inline-flex shrink-0">
              <Icon
                aria-hidden="true"
                className="size-4.5 shrink-0"
                data-slot="floating-pill-nav-icon"
                strokeWidth={isCapsuleTarget ? 2 : 1.65}
              />
              {item.hasIndicator ? (
                <span
                  aria-hidden="true"
                  className={cn(
                    "absolute -right-0.5 -top-0.5 size-2 rounded-full ring-2",
                    isCapsuleTarget
                      ? "bg-primary-foreground ring-primary"
                      : "bg-accent ring-card",
                  )}
                />
              ) : null}
            </span>
            <span
              className="sr-only sm:not-sr-only sm:whitespace-nowrap"
              data-slot="floating-pill-nav-label"
            >
              {item.label}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}

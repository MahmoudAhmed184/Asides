import type { CSSProperties } from "react";

import asidesLogoDark from "~/assets/asides-logo-dark.webp";
import asidesLogoLight from "~/assets/asides-logo-light.webp";
import { cn } from "~/lib/utils";

interface BrandLogoProps {
  className?: string;
}

const brandLogoStyle = {
  "--brand-logo-light": `url("${asidesLogoLight}")`,
  "--brand-logo-dark": `url("${asidesLogoDark}")`,
} as CSSProperties;

export function BrandLogo({ className }: BrandLogoProps) {
  return (
    <span
      aria-label="Asides"
      className={cn(
        "inline-block aspect-[360/96] h-8 shrink-0 bg-contain bg-left bg-no-repeat bg-[image:var(--brand-logo-light)] dark:bg-[image:var(--brand-logo-dark)]",
        className,
      )}
      role="img"
      style={brandLogoStyle}
    />
  );
}

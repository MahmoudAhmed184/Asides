import type { CSSProperties } from "react";

import askoraLogoDark from "~/assets/askora-logo-dark.webp";
import askoraLogoLight from "~/assets/askora-logo-light.webp";
import { cn } from "~/lib/utils";

interface BrandLogoProps {
  className?: string;
}

const brandLogoStyle = {
  "--brand-logo-light": `url("${askoraLogoLight}")`,
  "--brand-logo-dark": `url("${askoraLogoDark}")`,
} as CSSProperties;

export function BrandLogo({ className }: BrandLogoProps) {
  return (
    <span
      aria-label="Askora"
      className={cn(
        "inline-block aspect-[1413/329] h-8 shrink-0 bg-contain bg-left bg-no-repeat bg-[image:var(--brand-logo-light)] dark:bg-[image:var(--brand-logo-dark)]",
        className,
      )}
      role="img"
      style={brandLogoStyle}
    />
  );
}

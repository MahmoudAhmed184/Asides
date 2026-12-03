import { cn } from "~/lib/utils";

interface BrandLogoProps {
  className?: string;
}

export function BrandLogo({ className }: BrandLogoProps) {
  return (
    <span
      aria-label="Askora"
      className={cn(
        "inline-block aspect-[1413/329] h-8 shrink-0 bg-contain bg-left bg-no-repeat bg-[url('/askora-logo-light.webp')] dark:bg-[url('/askora-logo-dark.webp')]",
        className,
      )}
      role="img"
    />
  );
}

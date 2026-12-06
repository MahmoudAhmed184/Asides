import { cn } from "~/lib/utils";

interface BrandLogoProps {
  className?: string;
}

export function BrandLogo({ className }: BrandLogoProps) {
  return (
    <span
      aria-label="Asides"
      className={cn(
        "inline-flex h-8 shrink-0 select-none items-center gap-2 text-foreground",
        className,
      )}
      role="img"
    >
      <svg
        aria-hidden="true"
        className="h-[78%] w-auto shrink-0 text-primary"
        fill="none"
        viewBox="0 0 24 24"
        xmlns="http://www.w3.org/2000/svg"
      >
        <path
          d="M5 4.5A2.5 2.5 0 0 1 7.5 2h7.75L20 6.75V19.5A2.5 2.5 0 0 1 17.5 22h-10A2.5 2.5 0 0 1 5 19.5V4.5Z"
          stroke="currentColor"
          strokeWidth="1.75"
        />
        <path
          d="M15 2v4.5a1 1 0 0 0 1 1H20"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="1.75"
        />
        <path
          d="M8.5 11.25h7M8.5 15h4.75"
          stroke="currentColor"
          strokeLinecap="round"
          strokeWidth="1.75"
        />
      </svg>
      <span
        aria-hidden="true"
        className="font-serif text-xl font-semibold leading-none tracking-[-0.02em]"
      >
        Asides
      </span>
    </span>
  );
}

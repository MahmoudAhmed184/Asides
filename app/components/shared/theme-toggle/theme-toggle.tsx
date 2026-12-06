import { Button } from "~/components/ui/button/button";
import { applyThemePreference } from "~/lib/theme";
import { cn } from "~/lib/utils";

interface ThemeToggleProps {
  className?: string | undefined;
}

/**
 * Two-state theme switch for pages without settings access. The icons are
 * CSS-driven by the `.dark` root class, so server and client render the same
 * markup and no hydration gate is needed.
 */
export function ThemeToggle({ className }: ThemeToggleProps) {
  return (
    <Button
      aria-label="Toggle light or dark theme"
      className={cn("size-11 shrink-0 sm:size-10", className)}
      onClick={() => {
        const isDark = document.documentElement.classList.contains("dark");
        applyThemePreference(isDark ? "light" : "dark");
      }}
      size="icon"
      type="button"
      variant="ghost"
    >
      <svg
        aria-hidden="true"
        className="hidden size-4 dark:block"
        fill="none"
        height="24"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.75"
        viewBox="0 0 24 24"
        width="24"
      >
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2" />
        <path d="M12 20v2" />
        <path d="m4.93 4.93 1.41 1.41" />
        <path d="m17.66 17.66 1.41 1.41" />
        <path d="M2 12h2" />
        <path d="M20 12h2" />
        <path d="m6.34 17.66-1.41 1.41" />
        <path d="m19.07 4.93-1.41 1.41" />
      </svg>
      <svg
        aria-hidden="true"
        className="block size-4 dark:hidden"
        fill="none"
        height="24"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.75"
        viewBox="0 0 24 24"
        width="24"
      >
        <path d="M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401" />
      </svg>
    </Button>
  );
}

import { Monitor, Moon, Sun, type LucideIcon } from "lucide-react";
import { useState } from "react";

import { useHydrated } from "~/hooks/use-hydrated";

import {
  applyThemePreference,
  getStoredThemePreference,
  type ThemePreference,
} from "~/lib/theme";
import { cn } from "~/lib/utils";

const themeOptions = [
  {
    value: "light",
    label: "Light",
    description: "Bright surfaces with dark text.",
    icon: Sun,
  },
  {
    value: "dark",
    label: "Dark",
    description: "Dimmed surfaces with light text.",
    icon: Moon,
  },
  {
    value: "system",
    label: "System",
    description: "Follows your device setting automatically.",
    icon: Monitor,
  },
] as const satisfies readonly {
  value: ThemePreference;
  label: string;
  description: string;
  icon: LucideIcon;
}[];

export function AppearanceSettingsForm() {
  const mounted = useHydrated();
  const [preference, setPreference] = useState<ThemePreference | undefined>(
    undefined,
  );
  const activePreference =
    preference ?? (mounted ? getStoredThemePreference() : undefined);
  const activeOption = themeOptions.find(
    (option) => option.value === activePreference,
  );

  return (
    <div className="flex flex-col gap-5 p-4 sm:p-7">
      <fieldset className="flex flex-col gap-3">
        <legend className="text-sm font-medium leading-none">Theme</legend>
        <div className="mt-3 grid grid-cols-3 gap-2 sm:flex sm:flex-wrap">
          {themeOptions.map((option) => {
            const Icon = option.icon;
            const isSelected = option.value === activePreference;

            return (
              <label
                className={cn(
                  "inline-flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-full border px-2.5 text-sm font-semibold transition-colors has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/30 sm:h-10 sm:justify-start sm:gap-2 sm:px-4",
                  isSelected
                    ? "border-primary bg-primary text-primary-foreground"
                    : "bg-card text-foreground hover:border-border-strong",
                  !mounted && "cursor-default opacity-60",
                )}
                key={option.value}
              >
                <input
                  checked={isSelected}
                  className="sr-only"
                  disabled={!mounted}
                  name="themePreference"
                  onChange={() => {
                    setPreference(option.value);
                    applyThemePreference(option.value);
                  }}
                  type="radio"
                  value={option.value}
                />
                <Icon aria-hidden="true" className="size-4" />
                {option.label}
              </label>
            );
          })}
        </div>
        <p
          aria-live="polite"
          className="min-h-6 text-sm leading-6 text-muted-foreground"
        >
          {activeOption?.description ?? ""}
        </p>
      </fieldset>
      <p className="border-t pt-4 text-sm leading-6 text-muted-foreground">
        The theme is saved on this device and applies before you sign in too.
        Other devices keep their own setting.
      </p>
    </div>
  );
}

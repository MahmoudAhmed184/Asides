import { useId } from "react";

import { Switch } from "~/components/ui/switch/switch";
import { cn } from "~/lib/utils";

interface SettingsSwitchFieldProps {
  checked: boolean;
  description: string;
  disabled?: boolean | undefined;
  label: string;
  name: string;
  onChange: (checked: boolean) => void;
}

export function SettingsSwitchField({
  checked,
  description,
  disabled,
  label,
  name,
  onChange,
}: SettingsSwitchFieldProps) {
  const switchId = useId();
  const descriptionId = useId();

  return (
    <div className="flex items-start justify-between gap-4 rounded-xl border bg-secondary p-3">
      <span className="flex min-w-0 flex-col">
        <label
          className={cn(
            "text-sm font-medium",
            disabled ? "cursor-not-allowed" : "cursor-pointer",
          )}
          htmlFor={switchId}
        >
          {label}
        </label>
        <span
          className="mt-1 block text-sm leading-6 text-muted-foreground"
          id={descriptionId}
        >
          {description}
        </span>
      </span>
      <Switch
        aria-describedby={descriptionId}
        checked={checked}
        className="mt-0.5 shrink-0"
        disabled={disabled}
        id={switchId}
        onCheckedChange={onChange}
      />
      <input name={name} type="hidden" value={checked ? "true" : "false"} />
    </div>
  );
}

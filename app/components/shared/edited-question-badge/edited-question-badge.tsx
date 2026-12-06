import { PencilLine } from "lucide-react";

import { cn } from "~/lib/utils";

interface EditedQuestionBadgeProps {
  variant?: "badge" | "icon";
}

export function EditedQuestionBadge({
  variant = "badge",
}: EditedQuestionBadgeProps) {
  const isIconOnly = variant === "icon";

  return (
    <span
      aria-label={isIconOnly ? "Edited question" : undefined}
      className={cn(
        "inline-flex shrink-0 items-center text-muted-foreground",
        isIconOnly
          ? "size-10 justify-center"
          : "w-fit gap-1 rounded-md border bg-surface px-2 py-0.5 font-mono text-xs font-medium",
      )}
      data-slot="edited-question-badge"
      role={isIconOnly ? "img" : undefined}
      title="The profile owner edited the wording of this question."
    >
      <PencilLine
        aria-hidden="true"
        className={isIconOnly ? "size-4" : "size-3"}
      />
      {isIconOnly ? null : "Edited question"}
    </span>
  );
}

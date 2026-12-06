import type { ReactNode } from "react";

interface EmptyStateProps {
  title: string;
  description?: string;
  action?: ReactNode;
  icon?: ReactNode;
}

export function EmptyState({
  action,
  description,
  icon,
  title,
}: EmptyStateProps) {
  return (
    <section className="flex flex-col items-center gap-4 rounded-2xl border border-dashed bg-card px-6 py-10 text-center">
      {icon === undefined ? null : (
        <span
          aria-hidden="true"
          className="flex size-10 items-center justify-center rounded-xl border bg-surface text-muted-foreground [&_svg]:size-4"
        >
          {icon}
        </span>
      )}
      <div className="flex flex-col gap-1.5">
        <h2 className="text-base font-semibold text-foreground">{title}</h2>
        {description === undefined ? null : (
          <p className="mx-auto max-w-prose text-sm leading-6 text-muted-foreground">
            {description}
          </p>
        )}
      </div>
      {action}
    </section>
  );
}

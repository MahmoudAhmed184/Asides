import { lazy, Suspense, useState } from "react";

import { Button } from "~/components/ui/button/button";
import type { PublishedAnswerActionAnswer } from "~/features/answers/components/published-answer-actions/published-answer-actions";
import type { PublishedAnswerControlState } from "~/features/answers/types/answers.types";

const LazyPublishedAnswerActions = lazy(() =>
  import("~/features/answers/components/published-answer-actions").then(
    (module) => ({ default: module.PublishedAnswerActions }),
  ),
);

interface PublishedAnswerActionsTriggerProps {
  answer: PublishedAnswerActionAnswer;
  canReport: boolean;
  controls: PublishedAnswerControlState;
}

export function PublishedAnswerActionsTrigger({
  answer,
  canReport,
  controls,
}: PublishedAnswerActionsTriggerProps) {
  const [hasActivated, setHasActivated] = useState(false);

  if (!canReport && !controls.canManage) {
    return null;
  }

  const triggerFallback = (
    <div className="relative self-start">
      <Button
        aria-label="Answer actions"
        disabled={controls.disabled}
        onClick={() => {
          setHasActivated(true);
        }}
        onPointerDown={() => {
          setHasActivated(true);
        }}
        size="icon"
        type="button"
        variant="ghost"
      >
        <EllipsisIcon />
      </Button>
    </div>
  );

  if (!hasActivated) {
    return triggerFallback;
  }

  return (
    <Suspense fallback={triggerFallback}>
      <LazyPublishedAnswerActions
        answer={answer}
        canReport={canReport}
        controls={controls}
        defaultMenuOpen
      />
    </Suspense>
  );
}

function EllipsisIcon() {
  return (
    <svg
      aria-hidden="true"
      className="size-4"
      fill="none"
      height="24"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2"
      viewBox="0 0 24 24"
      width="24"
    >
      <circle cx="12" cy="12" r="1" />
      <circle cx="19" cy="12" r="1" />
      <circle cx="5" cy="12" r="1" />
    </svg>
  );
}

import { FileText, PencilLine, Trash2 } from "lucide-react";
import { Form, Link, useLocation } from "react-router";

import { EmptyState } from "~/components/shared/empty-state/empty-state";
import {
  AnonymousAvatar,
  ProfileIdentityLink,
} from "~/components/shared/profile-identity/profile-identity";
import { Button } from "~/components/ui/button/button";
import { createAnswerModalLink } from "~/features/answers/answer-modal";
import type { DraftAnswerView } from "~/features/answers/types/answers.types";
import { formatMediumDateTime } from "~/lib/date-format";

interface DraftsListProps {
  drafts: DraftAnswerView[];
  disabled?: boolean;
}

export function DraftsList({ disabled = false, drafts }: DraftsListProps) {
  const location = useLocation();

  if (drafts.length === 0) {
    return (
      <EmptyState
        action={
          <Button asChild variant="outline">
            <Link to="/inbox">Open inbox</Link>
          </Button>
        }
        description="Saved answer drafts will appear here."
        icon={<FileText aria-hidden="true" />}
        title="No drafts"
      />
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {drafts.map((draft) => (
        <DraftCard
          disabled={disabled}
          draft={draft}
          key={draft.questionPublicId}
          location={location}
        />
      ))}
    </div>
  );
}

function DraftCard({
  disabled,
  draft,
  location,
}: {
  disabled: boolean;
  draft: DraftAnswerView;
  location: {
    hash: string;
    pathname: string;
    search: string;
  };
}) {
  const answerHref = createAnswerHref({
    location,
    questionPublicId: draft.questionPublicId,
  });

  return (
    <article className="flex flex-col gap-3.5 rounded-2xl border bg-card p-4 text-card-foreground shadow-card sm:gap-4 sm:p-6">
      <header className="flex min-w-0 flex-col gap-2">
        <DraftQuestionSender draft={draft} />
        <p
          className="break-words font-serif text-xl font-semibold italic leading-8 text-foreground"
          dir={draft.direction}
        >
          {draft.questionText}
        </p>
      </header>

      <p className="whitespace-pre-wrap break-words text-sm leading-6 text-muted-foreground">
        {draft.answerPreview}
      </p>

      <footer className="flex flex-wrap items-center gap-2 border-t border-dashed pt-4">
        <Button asChild className="min-h-11 sm:min-h-9" size="sm" variant="outline">
          <Link
            defaultShouldRevalidate={false}
            id={answerHref.focusReturnId}
            mask={answerHref.mask}
            preventScrollReset
            to={answerHref.to}
          >
            <PencilLine data-icon="inline-start" />
            Continue
          </Link>
        </Button>
        <Form action="/drafts" method="post">
          <input name="intent" type="hidden" value="delete" />
          <input
            name="questionPublicId"
            type="hidden"
            value={draft.questionPublicId}
          />
          <Button
            className="min-h-11 sm:min-h-9"
            disabled={disabled}
            size="sm"
            type="submit"
            variant="ghost"
          >
            <Trash2 data-icon="inline-start" />
            Discard
          </Button>
        </Form>
      </footer>
    </article>
  );
}

function DraftQuestionSender({ draft }: { draft: DraftAnswerView }) {
  const timestamp = (
    <>
      <span aria-hidden="true">·</span>
      <time className="whitespace-nowrap" dateTime={draft.updatedAt}>
        Draft updated {formatDate(draft.updatedAt)}
      </time>
    </>
  );

  if (draft.sender !== undefined) {
    return <ProfileIdentityLink meta={timestamp} profile={draft.sender} />;
  }

  return (
    <div className="flex min-w-0 items-center gap-3">
      <AnonymousAvatar />
      <div className="flex min-w-0 flex-col">
        <span className="font-semibold leading-tight text-foreground">
          Anonymous
        </span>
        <div className="flex flex-col gap-0.5 font-mono text-xs text-muted-foreground sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-1.5">
          <span>Sender hidden</span>
          <span aria-hidden="true" className="hidden sm:inline">
            ·
          </span>
          <time className="whitespace-nowrap" dateTime={draft.updatedAt}>
            Draft updated {formatDate(draft.updatedAt)}
          </time>
        </div>
      </div>
    </div>
  );
}

function formatDate(value: string) {
  return formatMediumDateTime(value);
}

function createAnswerHref({
  location,
  questionPublicId,
}: {
  location: {
    hash: string;
    pathname: string;
    search: string;
  };
  questionPublicId: string;
}) {
  return createAnswerModalLink({ location, questionPublicId });
}

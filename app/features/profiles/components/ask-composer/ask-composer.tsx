import { Mail, Send } from "lucide-react";
import { useRef } from "react";
import { Form } from "react-router";

import { ActionToast } from "~/components/shared/action-toast/action-toast";
import { IdentitySwitch } from "~/components/shared/identity-switch/identity-switch";
import { PendingButton } from "~/components/shared/pending-button/pending-button";
import { Button } from "~/components/ui/button/button";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "~/components/ui/field/field";
import { Textarea } from "~/components/ui/textarea/textarea";
import type { PublicAskStateAllowed } from "~/features/profiles/types/profiles.types";
import type { PublicAskFlash } from "~/features/profiles/types/profiles.types";
import type { PublicProfileView } from "~/features/profiles/types/profiles.types";
import { getPromptSuggestions } from "~/features/profiles/prompt-suggestions";
import { cn } from "~/lib/utils";

interface AskComposerProps {
  ask: PublicAskStateAllowed;
  flash: PublicAskFlash | undefined;
  profile: PublicProfileView;
  timingToken: string;
}

export function AskComposer({
  ask,
  flash,
  profile,
  timingToken,
}: AskComposerProps) {
  const error = flash?.status === "error" ? flash : undefined;
  const questionRef = useRef<HTMLTextAreaElement>(null);
  const promptSuggestions = getPromptSuggestions(
    timingToken || profile.username,
  );

  function applyPromptSuggestion(prompt: string) {
    const question = questionRef.current;

    if (question === null) {
      return;
    }

    question.value = prompt;
    question.focus();
    question.setSelectionRange(prompt.length, prompt.length);
    question.dispatchEvent(new Event("input", { bubbles: true }));
  }

  return (
    <section
      aria-label="Public ask form"
      className="overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-card transition-colors duration-150 focus-within:border-primary/55"
      id="ask"
    >
      <ActionToast
        description={flash?.status === "success" ? flash.prompt : undefined}
        message={getAskToastMessage(flash)}
        tone={flash?.status === "success" ? "success" : "error"}
        trigger={flash}
      />
      <Form action={`/${profile.username}/questions`} method="post" replace>
        <FieldGroup className="gap-0">
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 border-b bg-surface px-4 py-3 sm:px-5 sm:py-3.5">
            <h2
              className="flex min-w-0 items-center gap-2 font-serif text-sm font-semibold leading-snug text-foreground sm:text-base"
              id="ask-title"
            >
              <Mail className="size-4 shrink-0 text-primary" aria-hidden="true" />
              <span>{getAskHeading(ask)}</span>
            </h2>
            <span className="shrink-0 font-mono text-xs font-medium text-muted-foreground">
              {ask.isSelfAsk
                ? "Your inbox"
                : ask.anonymousAllowed
                  ? "Anonymous"
                  : "Attributed"}
            </span>
          </div>
          <input name="timingToken" type="hidden" value={timingToken} />
          <div aria-hidden="true" className="hidden">
            <label htmlFor="public-ask-website">Website</label>
            <input
              autoComplete="off"
              id="public-ask-website"
              name="website"
              tabIndex={-1}
              type="text"
            />
          </div>

          <div className="border-b border-dashed px-4 py-3.5 sm:px-5 sm:py-4">
            <p className="text-sm leading-6 text-muted-foreground">
              {ask.description}
            </p>
            <PromptSuggestionGrid
              className="mt-2.5 sm:mt-3"
              onSelect={applyPromptSuggestion}
              prompts={promptSuggestions}
            />
          </div>

          <Field className="gap-0">
            <FieldLabel className="sr-only" htmlFor="public-question">
              Question
            </FieldLabel>
            <Textarea
              aria-describedby="public-question-description public-question-error"
              aria-invalid={
                error?.fieldErrors?.question === undefined ? undefined : true
              }
              className="min-h-24 resize-y rounded-none border-0 bg-transparent px-4 py-3.5 text-base leading-7 focus-visible:border-transparent focus-visible:ring-0 sm:min-h-28 sm:px-5 sm:py-4"
              defaultValue={error?.values.question}
              id="public-question"
              maxLength={500}
              name="question"
              placeholder={
                ask.isSelfAsk
                  ? "Ask yourself anything"
                  : `Ask ${profile.displayName} anything`
              }
              ref={questionRef}
              required
              rows={3}
            />
            <FieldError
              className="px-4 pb-3.5 sm:px-5 sm:pb-4"
              id="public-question-error"
              message={error?.fieldErrors?.question}
            />
          </Field>

          <div className="flex flex-col gap-3 border-t bg-surface px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <IdentityControls ask={ask} error={error} />
              <p
                className="text-xs font-medium leading-5 text-muted-foreground"
                id="public-question-description"
              >
                500 characters max. Incoming questions stay private unless
                answered.
              </p>
            </div>
            <PendingButton
              className="min-h-11 w-full px-5 sm:min-h-10 sm:w-fit"
              pendingText="Sending"
            >
              <Send data-icon="inline-start" />
              Send question
            </PendingButton>
          </div>
        </FieldGroup>
      </Form>
    </section>
  );
}

function getAskHeading(ask: PublicAskStateAllowed) {
  if (ask.isSelfAsk) {
    return "Ask yourself a question";
  }

  return ask.anonymousAllowed
    ? "Ask me anything anonymously"
    : "Ask me anything";
}

function getAskToastMessage(flash: PublicAskFlash | undefined) {
  if (flash?.status === "success") {
    return flash.message;
  }

  return flash?.formError;
}

function PromptSuggestionGrid({
  className,
  onSelect,
  prompts,
}: {
  className?: string | undefined;
  onSelect?: ((prompt: string) => void) | undefined;
  prompts: readonly string[];
}) {
  return (
    <div
      className={cn(
        "grid grid-cols-2 gap-2.5 sm:grid-cols-4",
        className,
      )}
      data-slot="prompt-suggestion-grid"
    >
      {prompts.map((prompt) => (
        <Button
          aria-label={`Use prompt: ${prompt}`}
          className="h-auto min-h-14 w-full min-w-0 items-start justify-start whitespace-normal rounded-xl border-border bg-surface/65 px-2.5 py-2 text-left text-xs font-medium leading-relaxed text-muted-foreground transition-colors duration-150 hover:border-primary/45 hover:bg-card hover:text-foreground disabled:opacity-100 sm:min-h-20 sm:px-3 sm:py-2.5"
          key={prompt}
          onClick={() => {
            onSelect?.(prompt);
          }}
          type="button"
          variant="outline"
        >
          {prompt}
        </Button>
      ))}
    </div>
  );
}

function IdentityControls({
  ask,
  error,
}: {
  ask: PublicAskStateAllowed;
  error: Extract<PublicAskFlash, { status: "error" }> | undefined;
}) {
  if (!ask.anonymousAllowed || !ask.attributedAllowed) {
    return (
      <input
        name="identityMode"
        type="hidden"
        value={ask.anonymousAllowed ? "anonymous" : "attributed"}
      />
    );
  }

  return (
    <IdentitySwitch
      defaultIdentity={error?.values.identityMode ?? ask.defaultIdentity}
    />
  );
}

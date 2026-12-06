import { PencilLine, Send, X } from "lucide-react";
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useId,
  useImperativeHandle,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from "react";
import { Form, useFetcher } from "react-router";

import { ActionToast } from "~/components/shared/action-toast/action-toast";
import { PendingButton } from "~/components/shared/pending-button/pending-button";
import {
  AnonymousAvatar,
  ProfileIdentityLink,
} from "~/components/shared/profile-identity/profile-identity";

import { Button } from "~/components/ui/button/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "~/components/ui/field/field";
import { Textarea } from "~/components/ui/textarea/textarea";
import { FollowUpPermissionControl } from "~/features/answers/components/answer-editor/follow-up-permission-control";
import { QuestionWordingControl } from "~/features/answers/components/answer-editor/question-wording-control";
import type {
  AnswerActionResult,
  AnswerEditorViewData,
  AnswerFieldErrors,
  AnswerFormValues,
} from "~/features/answers/types/answers.types";
import type { QuestionTextMode } from "~/features/answers/validations/answer.validations";
import { formatMediumDateTime } from "~/lib/date-format";
import { cn } from "~/lib/utils";

interface AnswerEditorProps {
  action?: string;
  actionResult?: AnswerActionResult | undefined;
  disabled: boolean;
  editor: AnswerEditorViewData;
  headerAction?: ReactNode;
  headingLevel?: 1 | 2;
  onDraftSavedBeforeClose?: (() => void) | undefined;
  ref?: Ref<AnswerEditorHandle> | undefined;
}

export interface AnswerEditorHandle {
  saveDraftBeforeClose: () => boolean;
}

interface QuestionEditSnapshot {
  editedQuestionText: string;
  questionTextMode: AnswerFormValues["questionTextMode"];
}

const answerCharacterLimit = 3_000;

export function AnswerEditor({
  action,
  actionResult,
  disabled,
  editor,
  headerAction,
  headingLevel,
  onDraftSavedBeforeClose,
  ref,
}: AnswerEditorProps) {
  const formId = useId();
  const fetcher = useFetcher<{ answer: AnswerActionResult }>();
  const draftActionResult = fetcher.data?.answer;
  const initialValues = getInitialValues(actionResult, editor.values);
  const [values, setValues] = useState(initialValues);
  const [cleanValues, setCleanValues] = useState(initialValues);
  const [questionEditSnapshot, setQuestionEditSnapshot] =
    useState<QuestionEditSnapshot>();
  const [submittedDraft, setSubmittedDraft] = useState<
    AnswerFormValues | undefined
  >(undefined);
  const [closeRequested, setCloseRequested] = useState(false);
  const [readyToCloseSignal, setReadyToCloseSignal] = useState<
    AnswerActionResult | undefined
  >(undefined);
  const [pendingResubmit, setPendingResubmit] = useState<
    { id: AnswerActionResult; values: AnswerFormValues } | undefined
  >(undefined);
  const [previousRouteActionResult, setPreviousRouteActionResult] = useState<
    AnswerActionResult | undefined
  >(actionResult);
  const [previousDraftActionResult, setPreviousDraftActionResult] = useState<
    AnswerActionResult | undefined
  >(draftActionResult);
  const [latestActionSource, setLatestActionSource] = useState<
    "route" | "draft" | undefined
  >(
    actionResult !== undefined
      ? "route"
      : draftActionResult !== undefined
        ? "draft"
        : undefined,
  );

  if (actionResult !== previousRouteActionResult) {
    setPreviousRouteActionResult(actionResult);

    if (actionResult !== undefined) {
      setLatestActionSource("route");
    }
  }

  let nextLatestActionSource = latestActionSource;

  if (draftActionResult !== previousDraftActionResult) {
    setPreviousDraftActionResult(draftActionResult);

    if (draftActionResult !== undefined) {
      nextLatestActionSource = "draft";
      setLatestActionSource("draft");
    }

    if (draftActionResult?.status === "draft_saved") {
      if (submittedDraft !== undefined) {
        setCleanValues(submittedDraft);
      }

      if (closeRequested) {
        if (
          submittedDraft !== undefined &&
          values.answerText.trim().length > 0 &&
          !areAnswerValuesEqual(values, submittedDraft)
        ) {
          setSubmittedDraft(values);
          setPendingResubmit({ id: draftActionResult, values });
        } else {
          setCloseRequested(false);
          setReadyToCloseSignal(draftActionResult);
        }
      }
    } else if (
      draftActionResult?.status === "invalid" ||
      draftActionResult?.status === "denied"
    ) {
      setCloseRequested(false);
    }
  }

  const effectiveActionResult =
    nextLatestActionSource === "draft"
      ? (draftActionResult ?? actionResult)
      : (actionResult ?? draftActionResult);
  const [previousEffectiveActionResult, setPreviousEffectiveActionResult] =
    useState<AnswerActionResult | undefined>(effectiveActionResult);
  const lastHandledCloseSignalRef = useRef<AnswerActionResult | undefined>(
    undefined,
  );
  const lastHandledResubmitRef = useRef<
    { id: AnswerActionResult; values: AnswerFormValues } | undefined
  >(undefined);
  const editQuestionButtonRef = useRef<HTMLButtonElement>(null);

  if (effectiveActionResult !== previousEffectiveActionResult) {
    setPreviousEffectiveActionResult(effectiveActionResult);

    if (
      effectiveActionResult?.status === "invalid" ||
      effectiveActionResult?.status === "denied"
    ) {
      setValues(effectiveActionResult.values);
    }
  }

  const fieldErrors = getFieldErrors(effectiveActionResult);
  const formError = getFormError(effectiveActionResult);
  const answerCharactersRemaining =
    answerCharacterLimit - values.answerText.length;
  const isSubmitting = fetcher.state !== "idle";
  const FormComponent = action === undefined ? Form : fetcher.Form;
  const Heading =
    (headingLevel ?? (action === undefined ? 1 : 2)) === 2 ? "h2" : "h1";
  const submitDraftValues = useCallback(
    (draftValues: AnswerFormValues) => {
      setSubmittedDraft(draftValues);
      void fetcher.submit(createDraftFormData(draftValues), {
        ...(action === undefined ? {} : { action }),
        method: "post",
      });
    },
    [action, fetcher],
  );
  const saveDraftIfNeeded = useCallback(
    (closeAfterSave: boolean) => {
      if (
        values.answerText.trim().length === 0 ||
        areAnswerValuesEqual(values, cleanValues)
      ) {
        return false;
      }

      if (
        fetcher.state !== "idle" &&
        fetcher.formData?.get("intent") === "publish"
      ) {
        return true;
      }

      if (closeAfterSave) {
        setCloseRequested(true);
      }

      if (
        fetcher.state !== "idle" &&
        submittedDraft !== undefined &&
        areAnswerValuesEqual(values, submittedDraft)
      ) {
        return true;
      }

      submitDraftValues(values);
      return true;
    },
    [
      cleanValues,
      fetcher.formData,
      fetcher.state,
      submitDraftValues,
      submittedDraft,
      values,
    ],
  );

  useImperativeHandle(
    ref,
    () => ({
      saveDraftBeforeClose: () => saveDraftIfNeeded(true),
    }),
    [saveDraftIfNeeded],
  );

  const handleDraftSavedBeforeClose = useEffectEvent(() => {
    onDraftSavedBeforeClose?.();
  });
  const handlePendingResubmit = useEffectEvent(
    (draftValues: AnswerFormValues) => {
      void fetcher.submit(createDraftFormData(draftValues), {
        ...(action === undefined ? {} : { action }),
        method: "post",
      });
    },
  );

  useEffect(() => {
    if (
      readyToCloseSignal !== undefined &&
      lastHandledCloseSignalRef.current !== readyToCloseSignal
    ) {
      lastHandledCloseSignalRef.current = readyToCloseSignal;
      handleDraftSavedBeforeClose();
    }
  }, [readyToCloseSignal]);

  useEffect(() => {
    if (
      pendingResubmit !== undefined &&
      lastHandledResubmitRef.current !== pendingResubmit
    ) {
      lastHandledResubmitRef.current = pendingResubmit;
      handlePendingResubmit(pendingResubmit.values);
    }
  }, [pendingResubmit]);

  const changeQuestionTextMode = (questionTextMode: QuestionTextMode) => {
    setQuestionEditSnapshot(undefined);
    setValues((current) => ({
      ...current,
      questionTextMode,
    }));
  };
  const startQuestionEditing = () => {
    setQuestionEditSnapshot({
      editedQuestionText: values.editedQuestionText,
      questionTextMode: values.questionTextMode,
    });
    setValues((current) => ({
      ...current,
      editedQuestionText:
        current.editedQuestionText.length === 0
          ? editor.question.text
          : current.editedQuestionText,
    }));
  };
  const cancelQuestionEditing = () => {
    if (questionEditSnapshot === undefined) {
      return;
    }

    setValues((current) => ({
      ...current,
      ...questionEditSnapshot,
    }));
    setQuestionEditSnapshot(undefined);
    window.requestAnimationFrame(() => {
      editQuestionButtonRef.current?.focus();
    });
  };

  return (
    <section
      aria-labelledby="answer-editor-title"
      className="flex max-h-full w-full max-w-[44rem] flex-col overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-card-hover"
    >
      <ActionToast
        message={getAnswerActionToastMessage(effectiveActionResult, formError)}
        tone={
          effectiveActionResult?.status === "draft_saved" ? "success" : "error"
        }
        trigger={effectiveActionResult}
      />
      <header className="flex shrink-0 items-center justify-between gap-3 border-b bg-surface px-4 py-3 sm:px-5 sm:py-3.5">
        <Heading
          className="font-serif text-lg font-semibold leading-tight text-foreground"
          id="answer-editor-title"
        >
          Answer question
        </Heading>
        {headerAction}
      </header>
      <FormComponent
        {...(action === undefined ? {} : { action })}
        aria-label="Answer editor"
        className="min-h-0 flex-1 overflow-y-auto"
        id={formId}
        method="post"
      >
        <FieldGroup className="gap-3.5 p-4 sm:gap-4 sm:p-5">
          <fieldset className="contents" disabled={disabled}>
            <QuestionContext
              editQuestionButtonRef={editQuestionButtonRef}
              editedQuestionError={fieldErrors.editedQuestionText}
              editedQuestionText={values.editedQuestionText}
              isEditingQuestion={questionEditSnapshot !== undefined}
              onCancelQuestionEditing={cancelQuestionEditing}
              onEditQuestion={startQuestionEditing}
              onEditedQuestionChange={(editedQuestionText) => {
                setValues((current) => ({
                  ...current,
                  editedQuestionText,
                  questionTextMode:
                    editedQuestionText === editor.question.text
                      ? "original"
                      : "edited",
                }));
              }}
              question={editor.question}
            />

            <QuestionWordingControl
              error={fieldErrors.questionTextMode}
              onChange={changeQuestionTextMode}
              value={values.questionTextMode}
            />

            <Field
              data-invalid={
                fieldErrors.answerText !== undefined ? true : undefined
              }
            >
              <div className="flex items-center justify-between gap-4">
                <FieldLabel htmlFor="answerText">Answer</FieldLabel>
                <span
                  className={cn(
                    "font-mono text-xs",
                    answerCharactersRemaining < 0
                      ? "text-destructive"
                      : "text-muted-foreground",
                  )}
                  id="answerText-counter"
                >
                  {formatCharacterCount(Math.max(answerCharactersRemaining, 0))}{" "}
                  left
                </span>
              </div>
              <Textarea
                aria-describedby="answerText-description answerText-counter answerText-message"
                aria-invalid={fieldErrors.answerText !== undefined}
                className="min-h-20 scroll-mb-32 sm:min-h-24"
                id="answerText"
                maxLength={answerCharacterLimit}
                name="answerText"
                onChange={(event) => {
                  setValues((current) => ({
                    ...current,
                    answerText: event.target.value,
                  }));
                }}
                onBlur={(event) => {
                  if (
                    event.relatedTarget instanceof HTMLButtonElement &&
                    event.relatedTarget.type === "submit"
                  ) {
                    return;
                  }

                  saveDraftIfNeeded(false);
                }}
                placeholder="Write the answer you will publish..."
                rows={3}
                value={values.answerText}
              />
              <FieldDescription id="answerText-description">
                3,000 characters max. Line breaks are preserved when published.
              </FieldDescription>
              <FieldError
                id="answerText-message"
                message={fieldErrors.answerText}
              />
            </Field>

            <FollowUpPermissionControl
              defaultPermission={editor.followUpPermissionDefault}
              error={fieldErrors.followUpPermissionOverride}
              onChange={(followUpPermissionOverride) => {
                setValues((current) => ({
                  ...current,
                  followUpPermissionOverride,
                }));
              }}
              value={values.followUpPermissionOverride}
            />
          </fieldset>
        </FieldGroup>
      </FormComponent>
      <footer className="shrink-0 border-t bg-surface px-4 py-3 sm:px-5 sm:py-3.5">
        <div className="flex justify-end">
          <PendingButton
            className="w-full sm:w-auto"
            disabled={disabled || isSubmitting}
            form={formId}
            name="intent"
            pending={
              isSubmitting && fetcher.formData?.get("intent") === "publish"
            }
            pendingText="Publishing"
            type="submit"
            value="publish"
          >
            <Send data-icon="inline-start" />
            Publish answer
          </PendingButton>
        </div>
      </footer>
    </section>
  );
}

function getInitialValues(
  actionResult: AnswerActionResult | undefined,
  editorValues: AnswerFormValues,
) {
  return actionResult?.status === "invalid" || actionResult?.status === "denied"
    ? actionResult.values
    : editorValues;
}

function areAnswerValuesEqual(left: AnswerFormValues, right: AnswerFormValues) {
  return (
    left.answerText === right.answerText &&
    left.questionTextMode === right.questionTextMode &&
    left.editedQuestionText === right.editedQuestionText &&
    left.followUpPermissionOverride === right.followUpPermissionOverride
  );
}

function getAnswerActionToastMessage(
  result: AnswerActionResult | undefined,
  formError: string | undefined,
) {
  if (result?.status === "draft_saved") {
    return "Draft saved.";
  }

  return formError;
}

function QuestionContext({
  editQuestionButtonRef,
  editedQuestionError,
  editedQuestionText,
  isEditingQuestion,
  onCancelQuestionEditing,
  onEditQuestion,
  onEditedQuestionChange,
  question,
}: {
  editQuestionButtonRef: Ref<HTMLButtonElement>;
  editedQuestionError?: string | undefined;
  editedQuestionText: string;
  isEditingQuestion: boolean;
  onCancelQuestionEditing: () => void;
  onEditQuestion: () => void;
  onEditedQuestionChange: (value: string) => void;
  question: AnswerEditorViewData["question"];
}) {
  const timestamp = (
    <>
      <span aria-hidden="true">·</span>
      <time className="whitespace-nowrap" dateTime={question.createdAt}>
        {formatDate(question.createdAt)}
      </time>
    </>
  );

  return (
    <div className="rounded-xl border bg-surface/80 p-3.5 sm:p-4">
      <div className="mb-2 flex items-center justify-between gap-2 sm:mb-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-xs font-medium text-muted-foreground">
            Question from
          </p>
          <IdentityBadge
            label={question.sender === undefined ? "Anonymous" : "Attributed"}
          />
        </div>
        {isEditingQuestion ? (
          <Button
            aria-label="Cancel editing"
            onClick={onCancelQuestionEditing}
            size="sm"
            type="button"
            variant="ghost"
          >
            <X aria-hidden="true" data-icon="inline-start" />
            Cancel
          </Button>
        ) : (
          <Button
            aria-label="Edit public question wording"
            onClick={onEditQuestion}
            ref={editQuestionButtonRef}
            size="icon"
            title="Edit public question wording"
            type="button"
            variant="ghost"
          >
            <PencilLine aria-hidden="true" className="size-4" />
          </Button>
        )}
      </div>
      {question.sender === undefined ? (
        <div className="flex min-w-0 items-center gap-3">
          <AnonymousAvatar />
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="font-semibold leading-tight text-foreground">
              Anonymous
            </span>
            <div className="flex flex-col gap-0.5 font-mono text-xs text-muted-foreground sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-1.5">
              <span>Sender hidden</span>
              <span aria-hidden="true" className="hidden sm:inline">
                ·
              </span>
              <time className="whitespace-nowrap" dateTime={question.createdAt}>
                {formatDate(question.createdAt)}
              </time>
            </div>
          </div>
        </div>
      ) : (
        <ProfileIdentityLink
          meta={timestamp}
          profile={question.sender}
        />
      )}
      {isEditingQuestion ? (
        <Field
          className="mt-4 border-t border-dashed pt-4"
          data-invalid={editedQuestionError === undefined ? undefined : true}
        >
          <FieldLabel className="sr-only" htmlFor="editedQuestionText">
            Edited question
          </FieldLabel>
          <Textarea
            aria-describedby="editedQuestionText-description editedQuestionText-message"
            aria-invalid={editedQuestionError !== undefined}
            autoFocus
            className="font-serif text-lg font-semibold italic leading-7"
            dir={question.direction}
            id="editedQuestionText"
            maxLength={500}
            name="editedQuestionText"
            onChange={(event) => {
              onEditedQuestionChange(event.target.value);
            }}
            rows={3}
            value={editedQuestionText}
          />
          <div className="flex items-start justify-between gap-3">
            <FieldDescription
              className="text-xs leading-5"
              id="editedQuestionText-description"
            >
              Published wording. The original stays private.
            </FieldDescription>
            <span className="shrink-0 font-mono text-xs text-muted-foreground">
              {formatCharacterCount(editedQuestionText.length)}/500
            </span>
          </div>
          <FieldError
            id="editedQuestionText-message"
            message={editedQuestionError}
          />
        </Field>
      ) : (
        <>
          <input
            name="editedQuestionText"
            type="hidden"
            value={editedQuestionText}
          />
          <p
            className="mt-3 whitespace-pre-wrap break-words border-t border-dashed pt-3 font-serif text-lg font-semibold italic leading-7 text-foreground sm:mt-3.5 sm:pt-3.5"
            dir={question.direction}
          >
            {question.text}
          </p>
        </>
      )}
    </div>
  );
}

function IdentityBadge({ label }: { label: "Anonymous" | "Attributed" }) {
  return (
    <span className="shrink-0 rounded-md border bg-card px-2 py-0.5 font-mono text-xs font-medium text-muted-foreground">
      {label}
    </span>
  );
}

function getFieldErrors(
  result: AnswerActionResult | undefined,
): AnswerFieldErrors {
  return result?.status === "invalid" ? result.fieldErrors : {};
}

function getFormError(result: AnswerActionResult | undefined) {
  if (result?.status === "invalid" || result?.status === "denied") {
    return result.formError;
  }

  return undefined;
}

function formatCharacterCount(value: number) {
  return new Intl.NumberFormat("en").format(value);
}

function createDraftFormData(values: AnswerFormValues) {
  const formData = new FormData();
  formData.set("intent", "save_draft");
  formData.set("answerText", values.answerText);
  formData.set("questionTextMode", values.questionTextMode);
  formData.set("editedQuestionText", values.editedQuestionText);
  formData.set(
    "followUpPermissionOverride",
    values.followUpPermissionOverride === "unknown" ||
      values.followUpPermissionOverride === null
      ? ""
      : values.followUpPermissionOverride,
  );

  return formData;
}

function formatDate(value: string) {
  return formatMediumDateTime(value);
}

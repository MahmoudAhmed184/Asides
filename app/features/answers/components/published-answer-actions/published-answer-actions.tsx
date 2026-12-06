import {
  Ellipsis,
  EyeOff,
  Flag,
  Pin,
  PinOff,
  Save,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import { useFetcher } from "react-router";

import { ActionToast } from "~/components/shared/action-toast/action-toast";
import {
  TOAST_RESULT_FIELD_NAME,
  TOAST_RESULT_FIELD_VALUE,
} from "~/components/shared/toast-result/toast-result";
import { ToastResultInput } from "~/components/shared/toast-result/toast-result-input";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "~/components/ui/alert-dialog/alert-dialog";
import { Button } from "~/components/ui/button/button";
import { buttonVariants } from "~/components/ui/button/button-variants";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu/dropdown-menu";
import { Field, FieldError, FieldLabel } from "~/components/ui/field/field";
import { Textarea } from "~/components/ui/textarea/textarea";
import type { PublishedAnswerActionIntent } from "~/features/answers/validations/answer.validations";
import type { PublishedAnswerActionResponsePayload } from "~/features/answers/routes/published-answer-actions.route";
import type { PublishedAnswerControlState } from "~/features/answers/types/answers.types";
import { PublicReportDialog } from "~/features/moderation/components/public-report-dialog";

export interface PublishedAnswerActionAnswer {
  publicId: string;
  answerText: string;
  pinPosition: number | null;
}

interface PublishedAnswerActionsProps {
  answer: PublishedAnswerActionAnswer;
  canReport: boolean;
  controls: PublishedAnswerControlState;
  defaultMenuOpen?: boolean | undefined;
}

interface PublishedAnswerActionFetcherData {
  publishedAnswer: PublishedAnswerActionResponsePayload;
}

type PublishedAnswerActionFetcher = ReturnType<
  typeof useFetcher<PublishedAnswerActionFetcherData>
>;
type ConfirmIntent = Extract<
  PublishedAnswerActionIntent,
  "delete" | "unpublish"
>;

export function PublishedAnswerActions({
  answer,
  canReport,
  controls,
  defaultMenuOpen = false,
}: PublishedAnswerActionsProps) {
  const [menuOpen, setMenuOpen] = useState(defaultMenuOpen);
  const [editOpen, setEditOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmIntent, setConfirmIntent] =
    useState<ConfirmIntent>("unpublish");
  const fetcher = useFetcher<PublishedAnswerActionFetcherData>();
  const isPending = fetcher.state !== "idle";
  const disabled = controls.disabled || isPending;
  const action = `/answers/${answer.publicId}/actions`;
  const result = fetcher.data?.publishedAnswer;
  const [previousResult, setPreviousResult] = useState(result);
  const [dialogErrorResult, setDialogErrorResult] = useState<
    PublishedAnswerActionResponsePayload | undefined
  >(undefined);

  if (result !== previousResult) {
    setPreviousResult(result);

    if (result?.status === "edited") {
      setEditOpen(false);
      setDialogErrorResult(undefined);
    } else if (
      result?.status === "unpublished" ||
      result?.status === "deleted"
    ) {
      setConfirmOpen(false);
      setDialogErrorResult(undefined);
    } else if (result?.status === "invalid" || result?.status === "denied") {
      setDialogErrorResult(result);
    }
  }

  if (!canReport && !controls.canManage) {
    return null;
  }

  function submitPinAction(intent: "pin" | "unpin") {
    setMenuOpen(false);
    const formData = new FormData();
    formData.set(TOAST_RESULT_FIELD_NAME, TOAST_RESULT_FIELD_VALUE);
    formData.set("intent", intent);
    void fetcher.submit(formData, { action, method: "post" });
  }

  return (
    <div className="relative self-start">
      <PublishedAnswerActionToast result={result} />
      <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
        <DropdownMenuTrigger asChild>
          <Button
            aria-label="Answer actions"
            disabled={disabled}
            size="icon"
            type="button"
            variant="ghost"
          >
            <Ellipsis aria-hidden="true" className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          aria-label="Answer actions"
          avoidCollisions={false}
          className="w-56"
          side="bottom"
        >
          {canReport ? (
            <DropdownMenuGroup>
              <DropdownMenuLabel>Answer actions</DropdownMenuLabel>
              <DropdownMenuItem
                onSelect={() => {
                  setMenuOpen(false);
                  setReportOpen(true);
                }}
              >
                <Flag data-icon="inline-start" />
                Report answer
              </DropdownMenuItem>
            </DropdownMenuGroup>
          ) : null}
          {canReport && controls.canManage ? <DropdownMenuSeparator /> : null}
          {controls.canManage ? (
            <>
              <DropdownMenuGroup>
                {canReport ? null : (
                  <DropdownMenuLabel>Answer actions</DropdownMenuLabel>
                )}
                <DropdownMenuItem
                  disabled={disabled}
                  onSelect={() => {
                    setMenuOpen(false);
                    setDialogErrorResult(undefined);
                    setEditOpen(true);
                  }}
                >
                  <Save data-icon="inline-start" />
                  Edit silently
                </DropdownMenuItem>
                {answer.pinPosition === null ? (
                  <DropdownMenuItem
                    disabled={disabled}
                    onSelect={() => {
                      submitPinAction("pin");
                    }}
                  >
                    <Pin data-icon="inline-start" />
                    Pin
                  </DropdownMenuItem>
                ) : (
                  <DropdownMenuItem
                    disabled={disabled}
                    onSelect={() => {
                      submitPinAction("unpin");
                    }}
                  >
                    <PinOff data-icon="inline-start" />
                    Unpin
                  </DropdownMenuItem>
                )}
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                <DropdownMenuItem
                  disabled={disabled}
                  onSelect={() => {
                    setMenuOpen(false);
                    setDialogErrorResult(undefined);
                    setConfirmIntent("unpublish");
                    setConfirmOpen(true);
                  }}
                >
                  <EyeOff data-icon="inline-start" />
                  Unpublish
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={disabled}
                  onSelect={() => {
                    setMenuOpen(false);
                    setDialogErrorResult(undefined);
                    setConfirmIntent("delete");
                    setConfirmOpen(true);
                  }}
                  variant="destructive"
                >
                  <Trash2 data-icon="inline-start" />
                  Delete
                </DropdownMenuItem>
              </DropdownMenuGroup>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>

      <PublicReportDialog
        canReport={canReport}
        onOpenChange={setReportOpen}
        open={reportOpen}
        targetId={answer.publicId}
        targetLabel="answer"
        targetType="thread_item"
        trigger="none"
      />

      <EditPublishedAnswerDialog
        action={action}
        answer={answer}
        disabled={disabled}
        errorResult={dialogErrorResult}
        fetcher={fetcher}
        isPending={isPending}
        onOpenChange={(nextOpen) => {
          if (!isPending) {
            if (!nextOpen) {
              setDialogErrorResult(undefined);
            }
            setEditOpen(nextOpen);
          }
        }}
        open={editOpen}
      />

      <ConfirmPublishedAnswerActionDialog
        action={action}
        disabled={disabled}
        errorResult={dialogErrorResult}
        fetcher={fetcher}
        intent={confirmIntent}
        isPending={isPending}
        onOpenChange={(nextOpen) => {
          if (!isPending) {
            if (!nextOpen) {
              setDialogErrorResult(undefined);
            }
            setConfirmOpen(nextOpen);
          }
        }}
        open={confirmOpen}
      />
    </div>
  );
}

function EditPublishedAnswerDialog({
  action,
  answer,
  disabled,
  errorResult,
  fetcher,
  isPending,
  onOpenChange,
  open,
}: {
  action: string;
  answer: PublishedAnswerActionAnswer;
  disabled: boolean;
  errorResult: PublishedAnswerActionResponsePayload | undefined;
  fetcher: PublishedAnswerActionFetcher;
  isPending: boolean;
  onOpenChange: (open: boolean) => void;
  open: boolean;
}) {
  const errorMessage = getDialogErrorMessage(errorResult, "edit");
  const textareaId = `answerText-${answer.publicId}`;
  const errorId = `${textareaId}-error`;

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Silent edit</DialogTitle>
          <DialogDescription>
            Update the answer without notifying followers or thread
            participants.
          </DialogDescription>
        </DialogHeader>

        <fetcher.Form
          action={action}
          aria-label="Edit published answer"
          className="flex flex-col gap-4"
          method="post"
        >
          <ToastResultInput />
          <input name="intent" type="hidden" value="edit" />
          <Field data-invalid={errorMessage !== undefined ? true : undefined}>
            <FieldLabel htmlFor={textareaId}>Answer text</FieldLabel>
            <Textarea
              aria-describedby={errorMessage !== undefined ? errorId : undefined}
              aria-invalid={errorMessage !== undefined}
              defaultValue={answer.answerText}
              disabled={disabled}
              id={textareaId}
              maxLength={3_000}
              name="answerText"
              rows={6}
            />
            <FieldError id={errorId} message={errorMessage} />
          </Field>
          <DialogFooter>
            <Button
              disabled={disabled}
              onClick={() => {
                onOpenChange(false);
              }}
              type="button"
              variant="outline"
            >
              Cancel
            </Button>
            <Button disabled={disabled} type="submit">
              <Save data-icon="inline-start" />
              {isPending ? "Saving..." : "Save answer"}
            </Button>
          </DialogFooter>
        </fetcher.Form>
      </DialogContent>
    </Dialog>
  );
}

function ConfirmPublishedAnswerActionDialog({
  action,
  disabled,
  errorResult,
  fetcher,
  intent,
  isPending,
  onOpenChange,
  open,
}: {
  action: string;
  disabled: boolean;
  errorResult: PublishedAnswerActionResponsePayload | undefined;
  fetcher: PublishedAnswerActionFetcher;
  intent: ConfirmIntent;
  isPending: boolean;
  onOpenChange: (open: boolean) => void;
  open: boolean;
}) {
  const errorMessage = getDialogErrorMessage(errorResult, intent);
  const copy =
    intent === "delete"
      ? {
          description:
            "This removes the public answer and leaves a compact removed state where the thread order needs to be preserved.",
          label: "Delete answer",
          title: "Delete answer?",
        }
      : {
          description:
            "This moves the answer back to Drafts. If it starts a thread, the entire thread and its follow-ups will be hidden until you publish the answer again.",
          label: "Unpublish answer",
          title: "Unpublish answer?",
        };

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{copy.title}</AlertDialogTitle>
          <AlertDialogDescription>{copy.description}</AlertDialogDescription>
        </AlertDialogHeader>
        <FieldError message={errorMessage} />
        <AlertDialogFooter>
          <AlertDialogCancel disabled={disabled}>Cancel</AlertDialogCancel>
          <fetcher.Form action={action} method="post">
            <ToastResultInput />
            <input name="intent" type="hidden" value={intent} />
            <AlertDialogAction
              className={
                intent === "delete"
                  ? buttonVariants({
                      className: "w-full sm:w-auto",
                      variant: "destructive",
                    })
                  : "w-full sm:w-auto"
              }
              disabled={disabled || isPending}
              onClick={(event) => {
                event.preventDefault();
                const form = event.currentTarget.form;
                if (form !== null) {
                  void fetcher.submit(form);
                }
              }}
              type="submit"
            >
              {intent === "delete" ? (
                <Trash2 data-icon="inline-start" />
              ) : (
                <EyeOff data-icon="inline-start" />
              )}
              {copy.label}
            </AlertDialogAction>
          </fetcher.Form>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function getDialogErrorMessage(
  result: PublishedAnswerActionResponsePayload | undefined,
  intent: "edit" | ConfirmIntent,
) {
  if (
    (result?.status !== "invalid" && result?.status !== "denied") ||
    result.values.intent !== intent
  ) {
    return undefined;
  }

  if (result.status === "invalid") {
    return result.fieldErrors.answerText ?? result.formError;
  }

  return result.formError;
}

function PublishedAnswerActionToast({
  result,
}: {
  result: PublishedAnswerActionResponsePayload | undefined;
}) {
  const toastCopy = getPublishedAnswerToastCopy(result);

  return (
    <ActionToast
      message={toastCopy.message}
      tone={toastCopy.tone}
      trigger={result}
    />
  );
}

function getPublishedAnswerToastCopy(
  result: PublishedAnswerActionResponsePayload | undefined,
): {
  message: string | undefined;
  tone: "error" | "success";
} {
  switch (result?.status) {
    case undefined:
      return { message: undefined, tone: "success" };
    case "edited":
      return { message: "Answer updated.", tone: "success" };
    case "pinned":
      return { message: "Answer pinned.", tone: "success" };
    case "unpinned":
      return { message: "Answer unpinned.", tone: "success" };
    case "unpublished":
      return { message: "Answer unpublished.", tone: "success" };
    case "deleted":
      return { message: "Answer deleted.", tone: "success" };
    case "invalid":
    case "denied":
      return { message: result.formError, tone: "error" };
  }
}

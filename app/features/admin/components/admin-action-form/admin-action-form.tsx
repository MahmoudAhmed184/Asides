import { ArrowLeft, CheckCircle2, ShieldCheck } from "lucide-react";
import { useId, useRef, useState } from "react";
import { Form, Link, useNavigation } from "react-router";

import { ActionToast } from "~/components/shared/action-toast/action-toast";
import { PendingButton } from "~/components/shared/pending-button/pending-button";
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
  Field,
  FieldError,
  FieldLabel,
} from "~/components/ui/field/field";
import { Select } from "~/components/ui/select/select";
import { Textarea } from "~/components/ui/textarea/textarea";
import {
  adminActionDescriptions,
  adminActionLabels,
  isDestructiveAdminAction,
  reportStatusLabels,
} from "~/features/admin/components/admin-labels";
import type {
  AdminReportActionResult,
  AdminReportStatus,
} from "~/features/admin/types/admin.types";
import {
  requiresAdminActionNotes,
  type AdminActionType,
} from "~/features/admin/validations/admin-validation-constants";
import { cn } from "~/lib/utils";

interface AdminActionFormProps {
  actionResult: AdminReportActionResult | undefined;
  availableActions: AdminActionType[];
  reportStatus?: AdminReportStatus | undefined;
}

/**
 * Sticky decision form for recording an audited moderation action against the
 * reported target, or a calm resolved state when no further actions apply.
 */
export function AdminActionForm({
  actionResult,
  availableActions,
  reportStatus,
}: AdminActionFormProps) {
  const formId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const notesRef = useRef<HTMLTextAreaElement>(null);
  const confirmedSubmitRef = useRef(false);
  const [selectedAction, setSelectedAction] = useState<AdminActionType>(
    getInitialActionType({ actionResult, availableActions }),
  );
  const [notes, setNotes] = useState(getInitialNotes(actionResult));
  const [confirmAction, setConfirmAction] = useState<AdminActionType | null>(
    null,
  );
  const [clientNotesError, setClientNotesError] = useState<string | null>(null);
  const [dismissedServerResult, setDismissedServerResult] = useState<
    AdminReportActionResult | undefined
  >(undefined);
  const [dismissedNotesServerResult, setDismissedNotesServerResult] = useState<
    AdminReportActionResult | undefined
  >(undefined);
  const [dismissedFormErrorResult, setDismissedFormErrorResult] = useState<
    AdminReportActionResult | undefined
  >(undefined);
  const navigation = useNavigation();
  const isSubmitting = navigation.state === "submitting";
  const serverFieldErrors =
    actionResult?.status === "invalid" && dismissedServerResult !== actionResult
      ? actionResult.fieldErrors
      : {};
  const serverNotesError =
    actionResult?.status === "invalid" &&
    dismissedNotesServerResult !== actionResult
      ? actionResult.fieldErrors.notes
      : undefined;
  const hasOriginalFieldError =
    actionResult?.status === "invalid" &&
    (actionResult.fieldErrors.actionType !== undefined ||
      actionResult.fieldErrors.notes !== undefined);
  const selectedActionRequiresNotes = requiresAdminActionNotes(selectedAction);
  const selectedIsDestructive = isDestructiveAdminAction(selectedAction);
  const notesError = clientNotesError ?? serverNotesError;
  const inlineFormError =
    dismissedFormErrorResult !== actionResult &&
    (actionResult?.status === "denied" ||
      (actionResult?.status === "invalid" && !hasOriginalFieldError))
      ? actionResult.formError
      : undefined;
  const actionToast = getAdminActionToast(actionResult);

  return (
    <section
      aria-labelledby="moderation-action-heading"
      className="overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-card"
    >
      <ActionToast
        message={actionToast?.message}
        tone={actionToast?.tone ?? "info"}
        trigger={actionResult}
      />

      <header className="border-b bg-surface/60 px-4 py-3.5 sm:px-6 sm:py-4">
        <h2
          className="font-serif text-xl font-semibold leading-tight text-foreground"
          id="moderation-action-heading"
        >
          Moderation action
        </h2>
        <p className="mt-1 text-sm leading-6 text-muted-foreground">
          {availableActions.length === 0
            ? "Resolution recorded in the audit log."
            : "Record an audited moderation decision."}
        </p>
      </header>

      <div className="p-4 sm:p-6">
        {availableActions.length === 0 ? (
          <div className="flex flex-col gap-4">
            <div className="flex items-start gap-3 rounded-xl border bg-surface/75 px-4 py-3 text-sm leading-6 text-foreground">
              <CheckCircle2
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0 text-primary"
              />
              <p>
                {reportStatus === undefined
                  ? "This report is closed. No further moderation actions are available."
                  : `This report is marked ${reportStatusLabels[reportStatus]}. No further moderation actions are available.`}
              </p>
            </div>
            <Button
              asChild
              className="min-h-11 w-full sm:min-h-10"
              variant="outline"
            >
              <Link to="/admin">
                <ArrowLeft aria-hidden="true" data-icon="inline-start" />
                Back to queue
              </Link>
            </Button>
          </div>
        ) : (
          <>
            <Form
              className="flex flex-col gap-5"
              id={formId}
              method="post"
              onSubmit={(event) => {
                if (confirmedSubmitRef.current) {
                  confirmedSubmitRef.current = false;
                  return;
                }

                const trimmedNotesLength = notes.trim().length;

                if (trimmedNotesLength > 1_000) {
                  event.preventDefault();
                  setClientNotesError(
                    "Notes must be 1,000 characters or fewer.",
                  );
                  notesRef.current?.focus();
                  return;
                }

                if (selectedActionRequiresNotes && trimmedNotesLength === 0) {
                  event.preventDefault();
                  setClientNotesError("Notes are required for this action.");
                  notesRef.current?.focus();
                  return;
                }

                if (!requiresAdminActionConfirmation(selectedAction)) {
                  return;
                }

                event.preventDefault();
                setConfirmAction(selectedAction);
              }}
              ref={formRef}
            >
              <Field
                data-invalid={
                  serverFieldErrors.actionType !== undefined ? true : undefined
                }
              >
                <FieldLabel htmlFor="actionType">Action</FieldLabel>
                <Select
                  aria-describedby="actionType-error actionType-guidance"
                  aria-invalid={
                    serverFieldErrors.actionType === undefined ? undefined : true
                  }
                  className="min-h-11 hover:bg-surface sm:min-h-10"
                  id="actionType"
                  name="actionType"
                  onValueChange={(value) => {
                    const nextAction = value as AdminActionType;
                    setSelectedAction(nextAction);
                    setDismissedServerResult(actionResult);
                    setDismissedFormErrorResult(actionResult);
                    if (
                      !requiresAdminActionNotes(nextAction) &&
                      notes.trim().length <= 1_000
                    ) {
                      if (
                        clientNotesError ===
                        "Notes are required for this action."
                      ) {
                        setClientNotesError(null);
                      }
                      setDismissedNotesServerResult(actionResult);
                    }
                  }}
                  value={selectedAction}
                >
                  {availableActions.map((action) => (
                    <option key={action} value={action}>
                      {adminActionLabels[action]}
                    </option>
                  ))}
                </Select>
                <p
                  className={cn(
                    "rounded-xl border px-3.5 py-2.5 text-xs leading-5 text-foreground",
                    selectedIsDestructive
                      ? "border-destructive/30 bg-destructive/10"
                      : selectedActionRequiresNotes
                        ? "border-warning/35 bg-warning/10"
                        : "border-border bg-surface/75 text-muted-foreground",
                  )}
                  id="actionType-guidance"
                >
                  {adminActionDescriptions[selectedAction]}
                </p>
                <FieldError
                  id="actionType-error"
                  message={serverFieldErrors.actionType}
                />
              </Field>

              <Field data-invalid={notesError !== undefined ? true : undefined}>
                <div className="flex items-baseline justify-between gap-2">
                  <FieldLabel htmlFor="notes">Notes</FieldLabel>
                  <span
                    className={cn(
                      "font-mono text-xs",
                      selectedActionRequiresNotes
                        ? "font-medium text-primary"
                        : "text-muted-foreground",
                    )}
                  >
                    {selectedActionRequiresNotes ? "Required" : "Optional"}
                  </span>
                </div>
                <Textarea
                  aria-describedby="notes-error"
                  aria-invalid={notesError === undefined ? undefined : true}
                  className="min-h-24 resize-y"
                  id="notes"
                  name="notes"
                  onChange={(event) => {
                    setNotes(event.currentTarget.value);
                    setClientNotesError(null);
                    setDismissedNotesServerResult(actionResult);
                    setDismissedFormErrorResult(actionResult);
                  }}
                  placeholder="Internal moderation rationale"
                  ref={notesRef}
                  rows={4}
                  value={notes}
                />
                <FieldError id="notes-error" message={notesError} />
              </Field>

              {inlineFormError !== undefined ? (
                <p
                  className="rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-xs leading-5 text-foreground"
                  role="alert"
                >
                  {inlineFormError}
                </p>
              ) : null}

              <PendingButton
                className="min-h-11 w-full sm:min-h-10"
                pendingText="Applying"
                type="submit"
                variant={selectedIsDestructive ? "destructive" : "default"}
              >
                <ShieldCheck data-icon="inline-start" />
                Apply action
              </PendingButton>
            </Form>

            <ConfirmAdminActionDialog
              actionType={confirmAction}
              disabled={isSubmitting}
              onConfirm={() => {
                confirmedSubmitRef.current = true;
                formRef.current?.requestSubmit();
              }}
              onOpenChange={(open) => {
                if (!open) {
                  setConfirmAction(null);
                }
              }}
            />
          </>
        )}
      </div>
    </section>
  );
}

function getAdminActionToast(result: AdminReportActionResult | undefined):
  | {
      message: string;
      tone: "error" | "success";
    }
  | undefined {
  if (result === undefined) {
    return undefined;
  }

  if (result.status === "invalid" || result.status === "denied") {
    return {
      message: result.formError,
      tone: "error",
    };
  }

  return {
    message: `${adminActionLabels[result.actionType]} applied.`,
    tone: "success",
  };
}

function ConfirmAdminActionDialog({
  actionType,
  disabled,
  onConfirm,
  onOpenChange,
}: {
  actionType: AdminActionType | null;
  disabled: boolean;
  onConfirm: () => void;
  onOpenChange: (open: boolean) => void;
}) {
  const label =
    actionType === null ? "Apply action" : adminActionLabels[actionType];
  const destructive =
    actionType !== null && isDestructiveAdminAction(actionType);

  return (
    <AlertDialog open={actionType !== null} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{label}?</AlertDialogTitle>
          <AlertDialogDescription>
            This will update the report, write an audit record, and apply the
            selected moderation change to the target.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel
            className="min-h-11 sm:min-h-10"
            disabled={disabled}
          >
            Cancel
          </AlertDialogCancel>
          <AlertDialogAction
            className={cn(
              destructive && buttonVariants({ variant: "destructive" }),
              "min-h-11 sm:min-h-10",
            )}
            disabled={disabled}
            onClick={onConfirm}
            type="button"
          >
            <ShieldCheck data-icon="inline-start" />
            {label}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function getInitialActionType({
  actionResult,
  availableActions,
}: AdminActionFormProps) {
  if (
    (actionResult?.status === "invalid" || actionResult?.status === "denied") &&
    availableActions.includes(actionResult.values.actionType as AdminActionType)
  ) {
    return actionResult.values.actionType as AdminActionType;
  }

  return availableActions[0] ?? "dismiss";
}

function getInitialNotes(actionResult: AdminReportActionResult | undefined) {
  if (actionResult?.status === "invalid" || actionResult?.status === "denied") {
    return actionResult.values.notes;
  }

  return "";
}

function requiresAdminActionConfirmation(actionType: AdminActionType) {
  return (
    actionType === "suspend_7_days" ||
    actionType === "suspend_30_days" ||
    actionType === "permanent_suspension" ||
    actionType === "hide_profile" ||
    actionType === "remove_public_content"
  );
}

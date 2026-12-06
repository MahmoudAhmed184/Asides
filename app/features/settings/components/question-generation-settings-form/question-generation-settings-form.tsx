import {
  FileCheckCorner,
  KeyRound,
  Plus,
  Save,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { Form } from "react-router";

import { ActionToast } from "~/components/shared/action-toast/action-toast";
import { PendingButton } from "~/components/shared/pending-button/pending-button";
import { Badge } from "~/components/ui/badge/badge";
import { Button } from "~/components/ui/button/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "~/components/ui/field/field";
import { Input } from "~/components/ui/input/input";
import { Select } from "~/components/ui/select/select";
import {
  QUESTION_GENERATION_AUTO_MODEL,
  QUESTION_GENERATION_MODEL_LABELS,
  questionGenerationModelPreferenceValues,
  type QuestionGenerationModelPreference,
} from "~/features/question-generation/question-generation.constants";
import {
  MAX_QUESTION_GENERATION_INTEREST_LENGTH,
  MIN_QUESTION_GENERATION_INTEREST_LENGTH,
  normalizeQuestionGenerationInterest,
} from "~/features/question-generation/question-generation-interest-policy";
import type {
  QuestionGenerationSettingsFieldErrors,
  QuestionGenerationSettingsSubmissionResult,
  QuestionGenerationSettingsViewData,
} from "~/features/question-generation/question-generation-settings.service.server";

interface QuestionGenerationSettingsFormProps {
  disabled: boolean;
  result: QuestionGenerationSettingsSubmissionResult | undefined;
  settings: QuestionGenerationSettingsViewData;
}

export function QuestionGenerationSettingsForm({
  disabled,
  result,
  settings,
}: QuestionGenerationSettingsFormProps) {
  // Only a failed preferences submission is relevant to local preference
  // state. Connection, disclosure, and disconnect forms intentionally omit
  // these fields; using their parsed defaults would erase loader-backed
  // preferences during a full-document POST render.
  const initialValues =
    result?.status === "invalid" && result.values.intent === "save_preferences"
      ? result.values
      : undefined;
  const [modelPreference, setModelPreference] =
    useState<QuestionGenerationModelPreference>(
      initialValues?.modelPreference ?? settings.modelPreference,
    );
  const [interests, setInterests] = useState(
    initialValues?.questionInterests ?? settings.questionInterests,
  );
  const [interestInput, setInterestInput] = useState("");
  const apiKeyInputRef = useRef<HTMLInputElement>(null);
  const fieldErrors = getFieldErrors(result);

  const pendingInterest = getValidPendingInterest({ interests, value: interestInput });
  const submittedInterests =
    pendingInterest === undefined ? interests : [...interests, pendingInterest];

  useEffect(() => {
    if (result?.values.intent === "connect" && result.status !== "invalid") {
      apiKeyInputRef.current?.form?.reset();
    }
  }, [result]);

  function addInterest() {
    const nextInterest = getValidPendingInterest({
      interests,
      value: interestInput,
    });

    if (nextInterest === undefined) {
      return;
    }

    setInterests((current) => [...current, nextInterest]);
    setInterestInput("");
  }

  function handleInterestKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter" && event.key !== ",") {
      return;
    }

    event.preventDefault();
    addInterest();
  }

  return (
    <div className="flex flex-col gap-6 p-4 text-card-foreground sm:gap-8 sm:p-6">
      <ActionToast
        message={getSettingsToastMessage(result)}
        tone={isSuccess(result) ? "success" : "error"}
        trigger={result}
      />

      <section aria-labelledby="gemini-connection-heading" className="grid grid-cols-1 gap-4">
        <SectionHeading
          description="Your key stays encrypted on Asides and is never shown again."
          icon={<KeyRound aria-hidden="true" className="mt-1 size-4 shrink-0" />}
          id="gemini-connection-heading"
          title="Gemini connection"
        />
        <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-secondary p-3">
          <span className="text-sm font-medium">Status</span>
          <Badge variant={settings.connected ? "secondary" : "outline"}>
            {settings.connected ? "Connected" : "Not connected"}
          </Badge>
        </div>

        <Form aria-label="Connect Gemini" className="grid grid-cols-1 gap-4" method="post">
          <input name="intent" type="hidden" value="connect" />
          <input name="modelPreference" type="hidden" value={modelPreference} />
          <fieldset className="contents" disabled={disabled}>
            <Field
              data-invalid={fieldErrors.geminiApiKey !== undefined ? true : undefined}
            >
              <FieldLabel htmlFor="geminiApiKey">
                {settings.connected ? "Replace Gemini API key" : "Gemini API key"}
              </FieldLabel>
              <Input
                aria-describedby="geminiApiKey-description geminiApiKey-message"
                aria-invalid={fieldErrors.geminiApiKey !== undefined}
                autoComplete="off"
                id="geminiApiKey"
                name="geminiApiKey"
                placeholder="Paste a Gemini API key"
                spellCheck={false}
                type="password"
                ref={apiKeyInputRef}
              />
              <FieldDescription id="geminiApiKey-description">
                Asides validates a replacement before saving it. The saved key is
                never displayed, even partially.
              </FieldDescription>
              <FieldError
                id="geminiApiKey-message"
                message={fieldErrors.geminiApiKey}
              />
            </Field>
          </fieldset>
          <PendingButton
            className="w-full sm:w-auto sm:self-start"
            disabled={disabled}
            pendingName="intent"
            pendingText={settings.connected ? "Replacing key" : "Connecting Gemini"}
            pendingValue="connect"
            type="submit"
          >
            <KeyRound data-icon="inline-start" />
            {settings.connected ? "Replace key" : "Connect Gemini"}
          </PendingButton>
        </Form>

        {settings.connected ? (
          <Form method="post">
            <input name="intent" type="hidden" value="disconnect" />
            <PendingButton
              className="w-full sm:w-auto"
              pendingName="intent"
              pendingText="Disconnecting"
              pendingValue="disconnect"
              type="submit"
              variant="outline"
            >
              <Trash2 data-icon="inline-start" />
              Disconnect Gemini
            </PendingButton>
          </Form>
        ) : undefined}
      </section>

      <section
        aria-labelledby="generation-preferences-heading"
        className="grid grid-cols-1 gap-4 border-t pt-6 sm:pt-8"
      >
        <SectionHeading
          description="Choose how Asides creates private questions for your inbox."
          icon={<SlidersHorizontal aria-hidden="true" className="mt-1 size-4 shrink-0" />}
          id="generation-preferences-heading"
          title="Questions"
        />
        <Form aria-label="Question generation preferences" method="post">
          <input name="intent" type="hidden" value="save_preferences" />
          <input name="questionInterests" type="hidden" value={submittedInterests.join("\n")} />
          <FieldGroup className="gap-5">
            <fieldset className="contents" disabled={disabled}>
              <Field
                data-invalid={fieldErrors.modelPreference !== undefined ? true : undefined}
              >
                <FieldLabel htmlFor="modelPreference">Active model</FieldLabel>
                <Select
                  aria-describedby="modelPreference-description modelPreference-message"
                  aria-invalid={fieldErrors.modelPreference !== undefined}
                  id="modelPreference"
                  name="modelPreference"
                  onValueChange={(value) => {
                    setModelPreference(
                      value as QuestionGenerationModelPreference,
                    );
                  }}
                  value={modelPreference}
                >
                  {questionGenerationModelPreferenceValues.map((model) => (
                    <option key={model} value={model}>
                      {QUESTION_GENERATION_MODEL_LABELS[model]}
                    </option>
                  ))}
                </Select>
                <FieldDescription id="modelPreference-description">
                  Auto uses {QUESTION_GENERATION_MODEL_LABELS[QUESTION_GENERATION_AUTO_MODEL]}.
                  Choose a specific model to avoid automatic fallback.
                </FieldDescription>
                <FieldError
                  id="modelPreference-message"
                  message={fieldErrors.modelPreference}
                />
              </Field>

              <Field
                data-invalid={fieldErrors.questionInterests !== undefined ? true : undefined}
              >
                <FieldLabel htmlFor="questionInterest">Question interests</FieldLabel>
                <div className="flex gap-2">
                  <Input
                    aria-describedby="questionInterest-description questionInterest-message"
                    aria-invalid={fieldErrors.questionInterests !== undefined}
                    dir="auto"
                    id="questionInterest"
                    onChange={(event) => {
                      setInterestInput(event.currentTarget.value);
                    }}
                    onBlur={() => {
                      if (pendingInterest !== undefined) {
                        setInterests((current) => [...current, pendingInterest]);
                        setInterestInput("");
                      }
                    }}
                    onKeyDown={handleInterestKeyDown}
                    placeholder="Add an interest"
                    value={interestInput}
                  />
                  <Button
                    aria-label="Add interest"
                    disabled={disabled}
                    onClick={addInterest}
                    type="button"
                    variant="outline"
                  >
                    <Plus aria-hidden="true" />
                  </Button>
                </div>
                <FieldDescription id="questionInterest-description">
                  Add up to 12 private interests. Press Enter or comma after each
                  one; each must be 2–40 characters.
                </FieldDescription>
                <InterestList
                  interests={interests}
                  onRemove={(interestIndex) => {
                    setInterests((current) =>
                      current.filter((_, index) => index !== interestIndex),
                    );
                  }}
                />
                <FieldError
                  id="questionInterest-message"
                  message={fieldErrors.questionInterests}
                />
              </Field>
            </fieldset>
            <PendingButton
              className="w-full sm:w-auto sm:self-start"
              disabled={disabled}
              pendingName="intent"
              pendingText="Saving preferences"
              pendingValue="save_preferences"
              type="submit"
            >
              <Save data-icon="inline-start" />
              Save preferences
            </PendingButton>
          </FieldGroup>
        </Form>
      </section>

      <section aria-labelledby="data-use-heading" className="grid grid-cols-1 gap-4 border-t pt-6 sm:pt-8">
        <SectionHeading
          description="Review this once before Asides can suggest questions."
          icon={<FileCheckCorner aria-hidden="true" className="mt-1 size-4 shrink-0" />}
          id="data-use-heading"
          title="Data use"
        />
        {settings.disclosureAcknowledged ? (
          <p className="rounded-xl border bg-secondary p-3 text-sm leading-6 text-muted-foreground">
            You acknowledged the current disclosure.
          </p>
        ) : (
          <Form aria-label="Acknowledge data use" className="grid grid-cols-1 gap-4" method="post">
            <input name="intent" type="hidden" value="acknowledge_disclosure" />
            <label className="flex items-start gap-3 rounded-xl border bg-secondary p-3 text-sm leading-6">
              <input
                aria-describedby="data-use-description data-use-message"
                className="mt-1 size-4 accent-primary"
                disabled={disabled}
                name="acknowledgeDisclosure"
                type="checkbox"
                value="true"
              />
              <span id="data-use-description">
                I understand Asides sends my selected public profile fields,
                saved interests, bounded published questions and answers, an
                optional topic, and generation controls to Google&apos;s Gemini API
                using my key. Private inbox questions, drafts, deleted content,
                reports, and moderation data are excluded.
              </span>
            </label>
            <FieldError
              id="data-use-message"
              message={fieldErrors.acknowledgeDisclosure}
            />
            <PendingButton
              className="w-full sm:w-auto sm:self-start"
              disabled={disabled}
              pendingName="intent"
              pendingText="Saving acknowledgement"
              pendingValue="acknowledge_disclosure"
              type="submit"
            >
              Acknowledge disclosure
            </PendingButton>
          </Form>
        )}
      </section>
    </div>
  );
}

function SectionHeading({
  description,
  icon,
  id,
  title,
}: {
  description: string;
  icon: ReactNode;
  id: string;
  title: string;
}) {
  return (
    <div className="flex items-start gap-3">
      {icon}
      <div>
        <h2 className="text-base font-semibold" id={id}>
          {title}
        </h2>
        <p className="text-sm leading-6 text-muted-foreground">{description}</p>
      </div>
    </div>
  );
}

function InterestList({
  interests,
  onRemove,
}: {
  interests: string[];
  onRemove: (index: number) => void;
}) {
  if (interests.length === 0) {
    return undefined;
  }

  return (
    <ul aria-label="Saved interests" className="flex flex-wrap gap-2">
      {interests.map((interest, index) => (
        <li className="max-w-full min-w-0" key={`${interest}:${String(index)}`}>
          <span className="inline-flex max-w-full min-w-0 items-center gap-1 rounded-full border bg-card py-1 pl-3 pr-1 text-sm">
            <span className="min-w-0 break-all" dir="auto">{interest}</span>
            <Button
              aria-label={`Remove ${interest}`}
              className="size-7 shrink-0 rounded-full p-0"
              onClick={() => {
                onRemove(index);
              }}
              type="button"
              variant="ghost"
            >
              <Trash2 aria-hidden="true" className="size-3.5" />
            </Button>
          </span>
        </li>
      ))}
    </ul>
  );
}

function getValidPendingInterest({
  interests,
  value,
}: {
  interests: string[];
  value: string;
}) {
  const normalized = value.trim();
  const characterCount = Array.from(normalized).length;
  const normalizedKey = normalizeQuestionGenerationInterest(normalized);

  if (
    characterCount < MIN_QUESTION_GENERATION_INTEREST_LENGTH ||
    characterCount > MAX_QUESTION_GENERATION_INTEREST_LENGTH ||
    interests.some(
      (interest) => normalizeQuestionGenerationInterest(interest) === normalizedKey,
    )
  ) {
    return undefined;
  }

  return normalized;
}

function getFieldErrors(
  result: QuestionGenerationSettingsSubmissionResult | undefined,
): QuestionGenerationSettingsFieldErrors {
  return result?.status === "invalid" ? result.fieldErrors : {};
}

function isSuccess(
  result: QuestionGenerationSettingsSubmissionResult | undefined,
): result is Extract<
  QuestionGenerationSettingsSubmissionResult,
  { status: "credential_connected" | "credential_replaced" | "credential_disconnected" | "preferences_saved" | "disclosure_acknowledged" }
> {
  return (
    result?.status === "credential_connected" ||
    result?.status === "credential_replaced" ||
    result?.status === "credential_disconnected" ||
    result?.status === "preferences_saved" ||
    result?.status === "disclosure_acknowledged"
  );
}

function getSettingsToastMessage(
  result: QuestionGenerationSettingsSubmissionResult | undefined,
) {
  if (result === undefined) {
    return undefined;
  }

  if (!isSuccess(result)) {
    return appendRetryAfter(
      result.formError,
      "retryAfterSeconds" in result ? result.retryAfterSeconds : undefined,
    );
  }

  const messages = {
    credential_connected: "Gemini connected.",
    credential_replaced: "Gemini key replaced.",
    credential_disconnected: "Gemini disconnected.",
    preferences_saved: "Question-generation preferences saved.",
    disclosure_acknowledged: "Data-use disclosure acknowledged.",
  } as const;

  return messages[result.status];
}

function appendRetryAfter(message: string, retryAfterSeconds: number | undefined) {
  if (retryAfterSeconds === undefined) {
    return message;
  }

  return `${message} Try again in ${formatRetryAfter(retryAfterSeconds)}.`;
}

function formatRetryAfter(seconds: number) {
  if (seconds < 60) {
    return `${String(seconds)} seconds`;
  }

  const minutes = Math.ceil(seconds / 60);
  return `${String(minutes)} minute${minutes === 1 ? "" : "s"}`;
}

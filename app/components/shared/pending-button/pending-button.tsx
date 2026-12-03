import type * as React from "react";
import { useNavigation } from "react-router";

import { Button } from "~/components/ui/button/button";

interface PendingButtonProps extends React.ComponentProps<typeof Button> {
  pending?: boolean;
  pendingName?: string;
  pendingText?: string;
  pendingValue?: string;
}

export function PendingButton({
  children,
  disabled,
  pending = false,
  pendingName,
  pendingText = "Working",
  pendingValue,
  ...props
}: PendingButtonProps) {
  const navigation = useNavigation();
  const isPending = pending || isButtonSubmissionPending({
    formData: navigation.formData,
    name: pendingName ?? getStringProp(props.name),
    state: navigation.state,
    value: pendingValue ?? getStringProp(props.value),
  });

  return (
    <Button disabled={disabled === true || isPending} {...props}>
      {isPending ? (
        <>
          <LoaderCircleIcon className="animate-spin" data-icon="inline-start" />
          {pendingText}
        </>
      ) : (
        children
      )}
    </Button>
  );
}

function isButtonSubmissionPending({
  formData,
  name,
  state,
  value,
}: {
  formData: FormData | undefined;
  name: string | undefined;
  state: ReturnType<typeof useNavigation>["state"];
  value: string | undefined;
}) {
  if (state !== "submitting") {
    return false;
  }

  if (name === undefined) {
    return true;
  }

  if (!formData?.has(name)) {
    return false;
  }

  if (value === undefined) {
    return true;
  }

  return formData.getAll(name).some((entry) => entry === value);
}

function getStringProp(value: unknown) {
  return typeof value === "string" ? value : undefined;
}

function LoaderCircleIcon(
  props: React.ComponentProps<"svg"> & { "data-icon"?: string },
) {
  return (
    <svg
      aria-hidden="true"
      fill="none"
      height="24"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2"
      viewBox="0 0 24 24"
      width="24"
      xmlns="http://www.w3.org/2000/svg"
      {...props}
    >
      <path d="M21 12a9 9 0 1 1-6.219-8.56" />
    </svg>
  );
}

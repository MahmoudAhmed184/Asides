import {
  TOAST_RESULT_FIELD_NAME,
  TOAST_RESULT_FIELD_VALUE,
} from "~/components/shared/toast-result/toast-result";
import { useHydrated } from "~/hooks/use-hydrated";

export function ToastResultInput() {
  const hydrated = useHydrated();

  if (!hydrated) {
    return null;
  }

  return (
    <input
      name={TOAST_RESULT_FIELD_NAME}
      type="hidden"
      value={TOAST_RESULT_FIELD_VALUE}
    />
  );
}

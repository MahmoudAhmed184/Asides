export const MIN_QUESTION_GENERATION_INTEREST_LENGTH = 2;
export const MAX_QUESTION_GENERATION_INTEREST_LENGTH = 40;

export function normalizeQuestionGenerationInterest(value: string) {
  return value.normalize("NFKC").trim().toLocaleLowerCase("und");
}

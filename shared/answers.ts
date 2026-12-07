export type Selection = number | number[];
export function selection(value: Selection | undefined | null): number[] {
  return value === undefined || value === null
    ? []
    : [...new Set(Array.isArray(value) ? value : [value])].sort((a, b) => a - b);
}
export function correctAnswers(question: {
  answerIndex: number | null;
  answerIndexes?: number[];
}): number[] {
  return selection(question.answerIndexes?.length ? question.answerIndexes : question.answerIndex);
}
export function isCorrect(
  question: { answerIndex: number | null; answerIndexes?: number[] },
  value: Selection | undefined,
): boolean {
  const expected = correctAnswers(question),
    actual = selection(value);
  return (
    expected.length > 0 &&
    expected.length === actual.length &&
    expected.every((n, i) => n === actual[i])
  );
}
export function multiple(question: {
  answerIndex: number | null;
  answerIndexes?: number[];
  selectionMode?: 'single' | 'multiple';
}): boolean {
  return question.selectionMode === 'multiple' || correctAnswers(question).length > 1;
}

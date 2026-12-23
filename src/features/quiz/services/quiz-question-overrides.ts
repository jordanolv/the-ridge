import type { QuizQuestionOverrideRecord } from '../quiz-reports.types';

export type QuizQuestionOverrides = ReadonlyMap<string, QuizQuestionOverrideRecord>;

export const NO_OVERRIDES: QuizQuestionOverrides = new Map();

interface Answerable {
  id: string;
  choices: string[];
  answer: number;
}

export function isQuestionDisabled(questionId: string, overrides: QuizQuestionOverrides): boolean {
  return overrides.get(questionId)?.disabled === true;
}

/** Bonne réponse corrigée parmi les choix affichés ; inchangée quand la correction n'y figure pas. */
export function withCorrectedAnswer<T extends Answerable>(question: T, overrides: QuizQuestionOverrides): T {
  const corrected = overrides.get(question.id)?.correctChoiceText;
  if (!corrected) return question;
  const answer = question.choices.indexOf(corrected);
  return answer === -1 || answer === question.answer ? question : { ...question, answer };
}

/**
 * Question prête à être tirée, ou `null` : désactivée, ou corrigée vers une réponse absente des
 * choix tirés (un format Montagne dont les leurres changent à chaque tirage).
 */
export function drawableQuestion<T extends Answerable>(question: T, overrides: QuizQuestionOverrides): T | null {
  const override = overrides.get(question.id);
  if (!override) return question;
  if (override.disabled) return null;
  if (override.correctChoiceText && !question.choices.includes(override.correctChoiceText)) return null;
  return withCorrectedAnswer(question, overrides);
}

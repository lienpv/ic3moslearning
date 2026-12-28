import { assertQuizReady, type QuestionRow } from './grade.ts';
import { isStableMediaPath } from '../forms/media.ts';

export interface ReadyQuestion extends QuestionRow { body: string; image: string | null }

export function assertStartableQuestions(questions: ReadyQuestion[]) {
  assertQuizReady(questions);
  if (!questions.every(q => typeof q.body === 'string' && q.body.trim() && typeof q.required === 'boolean')) throw Error('QUIZ_NOT_READY');
  for (const question of questions) {
    if (question.qtype === 'hot') {
      if (!question.image || !isStableMediaPath(question.image)) throw Error('QUIZ_MEDIA_NOT_READY');
      continue;
    }
    if (question.image !== null && !isStableMediaPath(question.image)) throw Error('QUIZ_MEDIA_NOT_READY');
    for (const option of question.options) {
      const image = (option as { image?: unknown }).image;
      if (image !== undefined && image !== null && !isStableMediaPath(image)) throw Error('QUIZ_MEDIA_NOT_READY');
    }
  }
}

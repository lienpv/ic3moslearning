import type { HotRegion } from './index';

export interface PublicQuizQuestion {
  id: string; qtype: 'mc' | 'cb' | 'grid' | 'hot' | 'match'; body: string; required: boolean; image: string | null;
  options: { i: number; text: string; image: string | null }[]; rows: { i: number; text: string }[] | null;
  ai?: boolean;
}
export interface StudentAttempt {
  attemptId: string; versionId: string; status: 'active'; seed: number; taskNo?: number; threshold?: number | null; day: string; expiresAt: string; now: string; seq: number;
  aiEnabled?: boolean;
  topic: { id: string; chude: string; test: string }; questions: PublicQuizQuestion[]; answers: Record<string, unknown>;
}
export interface SubmissionResult { attemptId: string; score: number; max: 1000; passed: boolean | null; threshold: number | null; submittedAt: string }

export interface ReviewQuestionGrade {
  questionId: string; correct: number[]; earned1000: number; max1000: number;
  rows: { i: number; correct: number | null; earned1000: number; max1000: number }[] | null;
  region?: HotRegion | null;
}
export interface StudentReview {
  attemptId: string; versionId?: string; day: string; seed: number; topic: StudentAttempt['topic'];
  questions: PublicQuizQuestion[]; answers: Record<string, unknown>; grading: ReviewQuestionGrade[]; result: SubmissionResult;
}

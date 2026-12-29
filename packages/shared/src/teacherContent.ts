export type TopicKind = 'shared' | 'teacher';
export type QuestionType = 'mc' | 'cb' | 'grid' | 'hot' | 'match';

export interface QuestionOption { text: string; image?: string | null }
export interface GridAnswerRow { text: string; correct: string; points: number }
export interface HotRegionValue { x: number; y: number; w: number; h: number }
export interface QuestionInput {
  qtype: QuestionType;
  required?: boolean;
  body: string;
  image?: string | null;
  options: QuestionOption[];
  rows?: GridAnswerRow[];
  answer?: number[] | HotRegionValue;
  points?: number;
}

export interface TeacherQuestion {
  id: string;
  topicId: string;
  position: number;
  qtype: QuestionType;
  body: string;
  options: QuestionOption[];
  required: boolean;
  image: string | null;
  rows: GridAnswerRow[] | null;
  answer: number[] | HotRegionValue;
  points: number;
  updatedAt: string;
}

export interface TeacherContentTopic {
  id: string;
  grade: number;
  subject: string;
  title: string;
  kind: TopicKind;
  questions: number;
  ready: boolean;
  version: number;
}

export interface TopicUsage { assignments: number; submissions: number }
export interface TopicCreateInput { requestId: string; khoi: number; chude: string; test: string }
export interface TopicCopyInput { requestId: string; chude?: string; test?: string }
export interface VersionedWrite { version: number }
export interface TopicQuestionsResponse { version: number; questions: TeacherQuestion[] }
export interface TopicWriteResponse { id: string; version: number; questions?: number }
export interface QuestionWriteResponse { id: string; version: number }

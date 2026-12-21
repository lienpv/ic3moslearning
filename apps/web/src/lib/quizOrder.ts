import type {PublicQuizQuestion} from '../../../../packages/shared/src/quiz';
import {shuffleWithSeed} from './shuffle';
export function quizOptions(q:PublicQuizQuestion,seed:number){let hash=seed;for(const c of q.id)hash=Math.imul(hash^c.charCodeAt(0),31);return shuffleWithSeed(q.options,hash);}

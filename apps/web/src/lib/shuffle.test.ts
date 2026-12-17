import {expect,it} from 'vitest';
import {shuffleWithSeed} from './shuffle';
it('keeps original indices stable, deterministic per seed without changing the source array',()=>{const source=Array.from({length:10},(_,i)=>i);const a=shuffleWithSeed(source,42);expect(a).toEqual(shuffleWithSeed(source,42));expect(a).not.toEqual(shuffleWithSeed(source,99));expect([...a].sort((a,b)=>a-b)).toEqual(source);expect(source).toEqual([0,1,2,3,4,5,6,7,8,9]);});

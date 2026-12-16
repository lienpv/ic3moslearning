import {mkdtempSync,rmdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {afterEach,expect,it} from 'vitest';
import {withOperatorLock} from '../../../tools/scripts/operatorLock';
const directories:string[]=[];
const directory=()=>{const dir=mkdtempSync(path.join(tmpdir(),'ic3-lock-test-'));directories.push(dir);return dir;};
afterEach(()=>{for(const dir of directories.splice(0))rmdirSync(dir);});
it('keeps a temporary credential matched to the sole winning bootstrap under concurrent calls',async()=>{
 const dir=directory(),keyring=new Map<string,string>(),database:string[]=[];
 const bootstrap=async(password:string)=>{
  const current=keyring.get('teacher');
  await Promise.resolve(); // both unprotected callers could read an empty store
  keyring.set('teacher',current||password);
  if(database.length)throw Error('INITIAL_TEACHER_ALREADY_EXISTS');
  database.push(current||password);
 };
 const results=await Promise.allSettled([
  withOperatorLock('test-project',()=>bootstrap('temporary-A'),dir),
  withOperatorLock('test-project',()=>bootstrap('temporary-B'),dir),
 ]);
 expect(results.filter(result=>result.status==='fulfilled')).toHaveLength(1);
 expect(database).toHaveLength(1);
 expect(keyring.get('teacher')).toBe(database[0]);
});
it('releases the lock after an operator error so a later retry can proceed',async()=>{
 const dir=directory();
 await expect(withOperatorLock('retry-project',async()=>{throw Error('failed');},dir)).rejects.toThrow('failed');
 await expect(withOperatorLock('retry-project',async()=>42,dir)).resolves.toBe(42);
});
it('rejects a project value that could escape the lock directory',async()=>{
 await expect(withOperatorLock('../other',async()=>42,directory())).rejects.toThrow('Invalid project');
});

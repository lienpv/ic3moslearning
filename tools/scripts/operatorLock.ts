import {openSync,closeSync,unlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';

export async function withOperatorLock<T>(project:string,action:()=>Promise<T>,directory=tmpdir()):Promise<T> {
 if(!/^[a-z0-9_-]{1,100}$/.test(project))throw Error('Invalid project');
 const file=path.join(directory,'ic3-operator-'+project+'.lock');
 let descriptor:number;
 try{descriptor=openSync(file,'wx',0o600);}
 catch(error){if((error as NodeJS.ErrnoException).code==='EEXIST')throw Error('Another IC3 operator is running. Retry after it finishes.');throw error;}
 try{return await action();}
 finally{closeSync(descriptor);unlinkSync(file);}
}

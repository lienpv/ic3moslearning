import type {ApiDb} from '../../_shared/db.ts';
import {tokenHash} from '../../_shared/session.ts';
import {ApiError} from './auth.ts';
export async function contentMutation<T>(db:ApiDb,token:string,requestId:unknown,action:string,input:Record<string,unknown>,legacy:()=>Promise<T>):Promise<T>{
 if(requestId===undefined)return legacy();
 if(typeof requestId!=='string'||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(requestId))throw new ApiError(400,'Mã yêu cầu chưa hợp lệ.');
 return db.rpc<T>('teacher_content_mutation',{p_token_hash:token,p_request_id:requestId,p_fingerprint:await tokenHash('content:mutation:v1:'+JSON.stringify({action,input})),p_action:action,p_input:input});
}

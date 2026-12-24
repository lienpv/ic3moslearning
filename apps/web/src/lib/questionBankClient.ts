import {apiFetch} from './api';import type {QuestionBankCatalog} from '../../../../packages/shared/src/questionBank';
export const bankRoot='/api/teacher/question-bank';
export const bankLabels={programs:'chương trình',subjects:'chủ đề',tests:'bộ đề'}as const;
export class QuestionBankClient{
 private value:QuestionBankCatalog|null=null;private pending:Promise<QuestionBankCatalog>|null=null;private epoch=0;private closed=false;
 constructor(readonly owner:string){}
 invalidate(){this.value=null;this.pending=null;this.epoch++;}
 adopt(value:QuestionBankCatalog){this.invalidate();this.value=value;}
 dispose(){this.closed=true;this.invalidate();}
 async load(force=false):Promise<QuestionBankCatalog>{if(this.closed)throw Error('Phiên quản lý đã thay đổi.');if(!force&&this.value)return this.value;if(!force&&this.pending)return this.pending;const epoch=++this.epoch;const request=apiFetch<QuestionBankCatalog>(bankRoot).then(value=>{if(this.closed||epoch!==this.epoch)throw Error('Phiên quản lý đã thay đổi.');if(!Array.isArray(value.programs)||!Array.isArray(value.subjects)||!Array.isArray(value.tests))throw Error('Danh mục ngân hàng đề chưa hợp lệ.');this.value=value;return value;}).finally(()=>{if(epoch===this.epoch)this.pending=null;});this.pending=request;return request;}
 async request<T>(path:string,method:string,body?:object):Promise<T>{if(this.closed)throw Error('Phiên quản lý đã thay đổi.');const epoch=this.epoch;const result=await apiFetch<T>(bankRoot+path,{method,...(body===undefined?{}:{body:JSON.stringify(body)})});if(this.closed||epoch!==this.epoch)throw Error('Phiên quản lý đã thay đổi.');return result;}
 async write<T>(path:string,method:string,body:object):Promise<T>{const result=await this.request<T>(path,method,body);this.invalidate();return result;}
}

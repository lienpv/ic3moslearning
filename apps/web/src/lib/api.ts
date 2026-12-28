export class ApiError extends Error{constructor(public status:number,message:string,public code?:string){super(message);}}
export async function apiFetch<T>(path:string,init:RequestInit={}):Promise<T>{
 const headers=new Headers(init.headers);if(!headers.has('X-Session-Role'))headers.set('X-Session-Role',window.location.pathname.startsWith('/giao-vien')?'teacher':'student');if(typeof init.body==='string'&&!headers.has('Content-Type'))headers.set('Content-Type','application/json');
 let response:Response;try{response=await fetch(path,{...init,headers,credentials:'same-origin'});}catch{throw new ApiError(0,'Chưa kết nối được máy chủ. Hãy thử lại.');}
 const data=response.status===204?null:await response.json().catch(()=>null);
 if(!response.ok)throw new ApiError(response.status,data?.error||'Chưa xử lý được yêu cầu. Hãy thử lại.',data?.code);
 return data as T;
}

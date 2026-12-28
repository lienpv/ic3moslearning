const scope='https://www.googleapis.com/auth/forms.body.readonly';
interface GoogleOAuth{initTokenClient(config:{client_id:string;scope:string;include_granted_scopes:boolean;callback:(response:{access_token?:string;scope?:string;error?:string})=>void;error_callback:()=>void}):{requestAccessToken(options:{prompt:string}):void}}
const oauth=()=> (window as unknown as {google?:{accounts?:{oauth2?:GoogleOAuth}}}).google?.accounts?.oauth2;
let loading:Promise<void>|null=null;
export function parseGoogleFormId(raw:string):{id:string|null;isResponderLink:boolean}{
 const trimmed=raw.trim();
 if(!trimmed)return {id:null,isResponderLink:false};
 if(/\/forms\/d\/e\//i.test(trimmed))return {id:null,isResponderLink:true};
 const match=trimmed.match(/\/forms\/d\/([A-Za-z0-9_-]{10,200})(?:[/?#]|$)/)||trimmed.match(/^([A-Za-z0-9_-]{10,200})$/);
 return match?{id:match[1],isResponderLink:false}:{id:null,isResponderLink:false};
}
export function loadGoogleFormsClient():Promise<void>{
 if(oauth())return Promise.resolve();if(loading)return loading;
 loading=new Promise<void>((resolve,reject)=>{const script=document.createElement('script');script.src='https://accounts.google.com/gsi/client';script.async=true;script.referrerPolicy='no-referrer';const timer=setTimeout(()=>{script.remove();loading=null;reject(Error('Chưa tải được kết nối Google. Hãy đóng và mở lại cửa sổ.'));},15000);
 script.onload=()=>{clearTimeout(timer);if(oauth())resolve();else{loading=null;reject(Error('Chưa mở được kết nối Google.'));}};script.onerror=()=>{clearTimeout(timer);script.remove();loading=null;reject(Error('Chưa tải được kết nối Google. Hãy kiểm tra mạng.'));};document.head.appendChild(script);
 });return loading;
}
export function authorizeForms(clientId:string):Promise<string>{
 return new Promise((resolve,reject)=>{const api=oauth();if(!api){reject(Error('Kết nối Google chưa tải xong. Hãy thử lại.'));return;}
 const client=api.initTokenClient({client_id:clientId,scope,include_granted_scopes:false,callback:response=>{if(response.error||!response.access_token||!response.scope?.split(' ').includes(scope))reject(Error('Chưa được cấp quyền đọc Google Forms. Bạn có thể kết nối lại.'));else resolve(response.access_token);},error_callback:()=>reject(Error('Cửa sổ Google đã đóng hoặc chưa mở được. Hãy thử lại.'))});client.requestAccessToken({prompt:'select_account'});
 });
}

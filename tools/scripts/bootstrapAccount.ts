export interface BootstrapUser {username:string;must_change_password:boolean}
export function readBootstrapUsers(value:unknown):BootstrapUser[] {
 // CLI 3.x wraps rows in agent mode, and returns a bare array in a normal terminal.
 const rows=Array.isArray(value)?value:value&&typeof value==='object'?(value as {rows?:unknown}).rows:undefined;
 if(!Array.isArray(rows)||!rows.every(row=>row&&typeof row==='object'&&typeof row.username==='string'&&typeof row.must_change_password==='boolean')){
  throw Error('Không đọc được trạng thái tài khoản từ Supabase CLI. Hãy kiểm tra kết nối và thử lại.');
 }
 return rows as BootstrapUser[];
}
export function requireInitialPassword(users:BootstrapUser[],username:string):void {
 const user=users.find(user=>user.username===username);
 if(!user)throw Error(`Không tìm thấy tài khoản ${username} trong CSDL đã chọn. Kiểm tra lại tên đăng nhập và project.`);
 if(!user.must_change_password)throw Error('Mật khẩu đã được đổi; mật khẩu tạm không còn dùng được.');
}

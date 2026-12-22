import {it, expect} from 'vitest';
import {sessionToken, requestSessionToken, sessionCookie} from '../../functions/_shared/session';
const student='a'.repeat(64),teacher='b'.repeat(64);
const both='ic3_session='+student+'; ic3_teacher_session='+teacher;
it('selects the session for the API route before considering the client role hint',()=>{
 expect(requestSessionToken(new Request('https://school.example/api/teacher/settings',{headers:{Cookie:both,'X-Session-Role':'student'}}))).toBe(teacher);
 expect(requestSessionToken(new Request('https://school.example/api/student/today',{headers:{Cookie:both,'X-Session-Role':'teacher'}}))).toBe(student);
 expect(requestSessionToken(new Request('https://school.example/api/auth/me',{headers:{Cookie:both,'X-Session-Role':'teacher'}}))).toBe(teacher);
});
it('accepts legacy sessions and rejects malformed or duplicate teacher cookies',()=>{
 expect(sessionToken('ic3_session='+student,'teacher')).toBe(student);
 expect(sessionToken(both+'; ic3_teacher_session='+teacher,'teacher')).toBeNull();
 expect(sessionToken(both.replace(teacher,'invalid'),'teacher')).toBeNull();
 expect(sessionToken(both)).toBe(student);
});
it('issues independent HttpOnly cookies with the same expiry and transport flags',()=>{
 expect(sessionCookie(teacher,'https://school.example',false,'teacher')).toContain('ic3_teacher_session='+teacher+'; HttpOnly; SameSite=Lax; Path=/; Max-Age=43200; Secure');
 expect(sessionCookie(student,'https://school.example')).toContain('ic3_session='+student);
 expect(sessionCookie('','https://school.example',true,'teacher')).toContain('ic3_teacher_session=;');
});

it('migrates an existing teacher session to its own cookie when restored',async()=>{
 const {createApi}=await import('../../functions/api/app');
 const actor={kind:'teacher',id:'teacher',schoolId:'school',displayName:'Teacher',mustChangePassword:false};
 const app=createApi({db:{async rpc<T>(){return actor as T;}},config:{appOrigin:'https://school.example',supabaseUrl:'https://school.supabase.co',serviceRoleKey:'unused',secretPepper:'x'.repeat(40)}});
 const response=await app.request('/api/auth/me',{headers:{Cookie:'ic3_session='+teacher,'X-Session-Role':'teacher'}});
 expect(response.status).toBe(200);
 expect(response.headers.get('set-cookie')).toContain('ic3_teacher_session='+teacher);
});

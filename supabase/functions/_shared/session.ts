type SessionKind = 'teacher' | 'student';

export async function tokenHash(token:string):Promise<string>{
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))),b=>b.toString(16).padStart(2,'0')).join('');
}

function readCookie(cookie: string | undefined, name: string): string | null | undefined {
 const values = (cookie || '').split(';').map(value => value.trim()).filter(value => value.startsWith(name + '='));
 if (!values.length) return undefined;
 if (values.length !== 1) return null;
 const value = values[0].slice(name.length + 1);
 return /^[a-f0-9]{64}$/.test(value) ? value : null;
}

export function sessionToken(cookie: string | undefined, kind?: SessionKind): string | null {
 const student = readCookie(cookie, 'ic3_session');
 const teacher = readCookie(cookie, 'ic3_teacher_session');
 if (kind === 'student') return student ?? null;
 if (kind === 'teacher') return teacher === undefined ? student ?? null : teacher;
 return student === undefined ? teacher ?? null : student;
}

export function requestSessionKind(request: Request): SessionKind | undefined {
 const path = new URL(request.url).pathname;
 if (path.startsWith('/api/student/')) return 'student';
 if (path.startsWith('/api/teacher/') || path.startsWith('/api/classes/') ||
     path === '/api/auth/login' || path === '/api/auth/change-password') return 'teacher';
 const role = request.headers.get('X-Session-Role');
 if (role === 'teacher' || role === 'student') return role;
 return undefined;
}

export function requestSessionToken(request: Request): string | null {
 return sessionToken(request.headers.get('Cookie') ?? undefined, requestSessionKind(request));
}

export function randomToken(){return Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');}

export function sessionCookie(token: string, origin: string, logout = false, kind: SessionKind = 'student') {
 const name = kind === 'teacher' ? 'ic3_teacher_session' : 'ic3_session';
 return `${name}=${logout ? '' : token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${logout ? 0 : 43200}${new URL(origin).protocol === 'https:' ? '; Secure' : ''}`;
}

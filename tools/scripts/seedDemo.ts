import {Pool} from 'pg';
import {seedTeacher} from './seedTeacher.ts';
import {hashSecret} from '../../supabase/functions/_shared/password.ts';
import {assertLocalDatabase} from '../../supabase/tests/api/helpers/testDb.ts';
process.loadEnvFile('.env.local');
const connectionString=process.env.DATABASE_URL||'';assertLocalDatabase(connectionString);
const pool=new Pool({connectionString}),pepper=process.env.SECRET_PEPPER||'';
try{
 const teacherId=await seedTeacher(pool,{school:'Trường học thử IC3',username:'giaovien.demo',password:'DemoLocal123',displayName:'Giáo viên chạy thử',pepper});
 const schoolId=(await pool.query('select school_id from public.users where id=$1',[teacherId])).rows[0].school_id;
 await pool.query("insert into public.classes(school_id,teacher_id,khoi,name,locked,note) values($1,$2,4,'4.G1',false,'Lớp giả lập để chạy thử') on conflict(school_id,name) do nothing",[schoolId,teacherId]);
 const cls=(await pool.query("select id,teacher_id from public.classes where school_id=$1 and name='4.G1'",[schoolId])).rows[0];
 if(cls.teacher_id!==teacherId)throw Error('Demo class owner mismatch');
 for(const [fullName,pin] of [['Học sinh mẫu A','0012'],['Học sinh mẫu B','0034']]){
  const key=fullName.normalize('NFC').trim().toLowerCase();
  if((await pool.query('select 1 from public.students where class_id=$1 and name_key=$2',[cls.id,key])).rowCount)continue;
  await pool.query('insert into public.students(class_id,full_name,name_key,note,pin_hash) values($1,$2,$3,$4,$5)',[cls.id,fullName,key,'Dữ liệu giả lập',await hashSecret(pin,pepper)]);
 }
 console.log('Đã chuẩn bị dữ liệu đăng nhập local. Tài khoản đã có được giữ nguyên mật khẩu/PIN. Xem README.md.');
}finally{await pool.end();}

import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {chromium} from '@playwright/test';
import {Pool} from 'pg';
import write from 'write-excel-file/node';
import read from 'read-excel-file/node';
// Dedicated synthetic fixtures; never touch a hosted database or use hosted credentials.
process.loadEnvFile('.env.local');
const url=new URL(process.env.DATABASE_URL);
assert.ok(['127.0.0.1','localhost'].includes(url.hostname)&&url.port==='65422'&&url.pathname==='/postgres'&&!url.search&&!url.hash);
const pool=new Pool({connectionString:url.href}),origin='http://localhost:5173';
const output=new URL('../../.superpowers/sdd/first-playable/excel-smoke/',import.meta.url);await mkdir(output,{recursive:true});
let school,debugPage;const browser=await chromium.launch({channel:'chrome',headless:true});
try{
 school=(await pool.query("insert into public.schools(name) values('Synthetic Excel browser') returning id")).rows[0].id;
 const teacher=(await pool.query("insert into public.users(school_id,username,password_hash,display_name,role,must_change_password) values($1,$2,'unused','Synthetic','teacher',false) returning id",[school,'xls-browser-'+crypto.randomUUID()])).rows[0].id;
 const token=Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('hex'),hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))).toString('hex');
 await pool.query("insert into public.app_sessions(token_hash,kind,user_id,expires_at) values($1,'teacher',$2,now()+interval '1 hour')",[hash,teacher]);
 const template=await read(fileURLToPath(new URL('../../apps/web/public/templates/IC3_Import_v1.xlsx',import.meta.url)));
 assert.deepEqual(template.map(s=>s.sheet),['HuongDan','LopHoc','HocSinh','BoDe']);
 const fixture=[{sheet:'LopHoc',data:[['Mã lớp','Khối','Ghi chú'],['4.XLB',4,'']]},{sheet:'HocSinh',data:[['Mã lớp','Mã học sinh','Họ và tên','Ghi chú'],...Array.from({length:7},(_,i)=>['4.XLB',String(i+1).padStart(3,'0'),i<2?'Tên trùng':'Học sinh thử '+i,''])]},{sheet:'BoDe',data:[['Mã đề','Khối','Chủ đề','Tên bộ đề','Link chỉnh sửa Google Forms'],['DE1',4,'Thiết bị','Bàn phím','https://docs.google.com/forms/d/FORM_ID_12345/edit']]}];
 const fixturePath=fileURLToPath(new URL('fixture.xlsx',output));await write(fixture.map(s=>({...s,data:s.data.map(row=>row.map(value=>({type:typeof value==='number'?Number:String,value})))}))).toFile(fixturePath);
 const context=await browser.newContext({viewport:{width:1280,height:900},acceptDownloads:true});await context.addCookies([{name:'ic3_session',value:token,url:origin,httpOnly:true,sameSite:'Lax'}]);
 const page=await context.newPage(),errors=[];debugPage=page;page.on('pageerror',e=>errors.push(e.message));
 await page.goto(origin+'/giao-vien');await page.getByRole('button',{name:'Nhập dữ liệu từ Excel'}).click();
 await page.getByLabel('Chọn file Excel').setInputFiles(fixturePath);
 await page.getByRole('button',{name:'Xác nhận nhập dữ liệu'}).waitFor();
 assert.equal((await pool.query('select count(*)::int n from public.classes where school_id=$1',[school])).rows[0].n,0,'Selecting a file must not write');
 await page.getByText('Xem danh sách 7 học sinh').click();await page.getByRole('cell',{name:'Tên trùng A',exact:true}).waitFor();
 await page.screenshot({path:fileURLToPath(new URL('desktop-preview.png',output)),fullPage:true});
 let drop=true;await page.route('**/api/teacher/import/commit',async route=>{if(drop){drop=false;const response=await route.fetch();assert.equal(response.status(),200);await route.abort('failed');}else await route.continue();});
 await page.getByRole('button',{name:'Xác nhận nhập dữ liệu'}).click();await page.getByRole('button',{name:'Thử lại, nhập tiếp'}).waitFor();
 assert.equal((await pool.query('select count(*)::int n from public.students s join public.classes c on c.id=s.class_id where c.school_id=$1',[school])).rows[0].n,5);
 await page.getByRole('button',{name:'Thử lại, nhập tiếp'}).click();await page.getByText('Nhập dữ liệu thành công.',{exact:false}).waitFor();
 assert.equal((await pool.query('select count(*)::int n from public.students s join public.classes c on c.id=s.class_id where c.school_id=$1',[school])).rows[0].n,7);
 const downloadPromise=page.waitForEvent('download');await page.getByRole('button',{name:'Tải file PIN mới',exact:true}).click();const download=await downloadPromise;const pinFile=fileURLToPath(new URL('pins.xlsx',output));await download.saveAs(pinFile);
 const pinSheet=(await read(pinFile))[0];assert.equal(pinSheet.data.length,8);assert.ok(pinSheet.data.slice(1).every(row=>typeof row[1]==='string'&&/^00\d$/.test(row[1])&&typeof row[3]==='string'&&/^\d{4}$/.test(row[3])));
 assert.ok(!JSON.stringify(await page.evaluate(()=>({...localStorage}))).includes('pin'));
 await page.setViewportSize({width:390,height:844});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 assert.ok(await page.locator('dialog').evaluate(d=>d.scrollWidth<=d.clientWidth));await page.screenshot({path:fileURLToPath(new URL('mobile-result.png',output)),fullPage:true});
 await page.getByRole('button',{name:'Đóng nhập Excel'}).click();await page.getByRole('button',{name:'Nhập dữ liệu từ Excel'}).click();await page.getByLabel('Chọn file Excel').setInputFiles(fixturePath);await page.getByRole('button',{name:'Xác nhận nhập dữ liệu'}).waitFor();
 await page.getByRole('button',{name:'Xác nhận nhập dữ liệu'}).click();await page.getByText('Nhập dữ liệu thành công.',{exact:false}).waitFor();assert.equal(await page.getByRole('button',{name:'Tải file PIN mới',exact:true}).count(),0,'Reimport must not reveal/reset existing PINs');
 assert.deepEqual(errors,[]);console.log(JSON.stringify({passed:true,syntheticStudents:7,selectFileWrites:false,lostResponseRetry:true,pinsText:true,reimportKeepsPins:true,desktop:'1280x900',mobile:'390x844',pageErrors:0}));
}catch(error){if(debugPage){await debugPage.screenshot({path:fileURLToPath(new URL('failure.png',output)),fullPage:true});console.error((await debugPage.locator('dialog').innerText().catch(()=>'')));}throw error;}finally{
 await browser.close();if(school){await pool.query('delete from public.app_sessions where user_id in(select id from public.users where school_id=$1)',[school]);await pool.query('delete from public.resource_revisions where school_id=$1',[school]);await pool.query('delete from public.classes where school_id=$1',[school]);await pool.query('delete from public.topics where owner_id in(select id from public.users where school_id=$1)',[school]);await pool.query('delete from public.users where school_id=$1',[school]);await pool.query('delete from public.schools where id=$1',[school]);}await pool.end();
}

import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

// Uses synthetic local fixtures only; never send demo credentials to a cloud URL.
const origin='http://localhost:5173';
const output=new URL('../../.superpowers/sdd/first-playable/preview-smoke/',import.meta.url);
await mkdir(output,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true});
try {
 const context=await browser.newContext({viewport:{width:1280,height:900}});
 const page=await context.newPage();
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto(origin);
 await page.getByText('Đã sẵn sàng',{exact:true}).waitFor();
 const checkWidth=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Horizontal overflow');
 await checkWidth();
 await page.screenshot({path:fileURLToPath(new URL('desktop.png',output)),fullPage:true});
 await page.getByLabel('Lớp của em').selectOption({label:'4.G1'});
 await page.getByLabel('Tên của em').selectOption({label:'Học sinh mẫu A'});
 await page.getByLabel('Mã PIN gồm 4 số').fill('0012');
 await page.getByRole('button',{name:'Vào lớp học'}).click();
 await page.getByRole('heading',{name:'Chào em, Học sinh mẫu A!'}).waitFor();
 const session=(await context.cookies()).find(cookie=>cookie.name==='ic3_session');
 assert.ok(session?.httpOnly);assert.equal(session.sameSite,'Lax');
 await page.getByRole('button',{name:'Đăng xuất'}).click();
 await page.getByRole('heading',{name:'Lớp học của em'}).waitFor();
 await page.setViewportSize({width:390,height:844});
 await checkWidth();
 await page.screenshot({path:fileURLToPath(new URL('mobile.png',output)),fullPage:true});
 await page.getByRole('link',{name:'Góc giáo viên',exact:true}).click();
 await page.getByRole('heading',{name:'Góc giáo viên'}).waitFor();
 assert.ok(page.url().endsWith('/giao-vien'));
 await checkWidth();
 await page.screenshot({path:fileURLToPath(new URL('mobile-teacher.png',output)),fullPage:true});
 assert.deepEqual(errors,[]);
 console.log(JSON.stringify({passed:true,desktop:'1280x900',mobile:'390x844',student:'login/logout via Vite → Edge → PostgreSQL',httpOnly:true,teacher:'login route/form',screenshots:fileURLToPath(output)}));
} finally {await browser.close();}

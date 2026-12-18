// @vitest-environment jsdom
import {it,expect,vi,afterEach} from 'vitest';
import {printPage} from './printPage';
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();});

it('alerts when the browser blocks the print window',()=>{
 vi.stubGlobal('open',vi.fn(()=>null));
 const alert=vi.fn();vi.stubGlobal('alert',alert);
 printPage('Thống kê 2026-12');
 expect(alert).toHaveBeenCalledWith('Trình duyệt đang chặn cửa sổ in, hãy cho phép rồi thử lại');
});

it('prints the current note text safely rather than the original textarea HTML',()=>{
 document.body.innerHTML='<section data-print-area><textarea></textarea></section>';(document.querySelector('textarea') as HTMLTextAreaElement).value='Ghi chú mới <b>đã đổi</b>';
 const target=document.implementation.createHTMLDocument();vi.stubGlobal('open',vi.fn(()=>({document:target,focus:vi.fn(),print:vi.fn()})));
 printPage('Thống kê <img src=x onerror=alert(1)>');expect(target.body.textContent).toContain('Ghi chú mới <b>đã đổi</b>');expect(target.querySelector('title img')).toBeNull();document.body.innerHTML='';
});
it('escapes a title that could otherwise inject markup into the print document',()=>{
 const target=document.implementation.createHTMLDocument();vi.stubGlobal('open',vi.fn(()=>({document:target,focus:vi.fn(),print:vi.fn()})));printPage('</title><script>alert(1)</script>');expect(target.querySelector('script')).toBeNull();
});
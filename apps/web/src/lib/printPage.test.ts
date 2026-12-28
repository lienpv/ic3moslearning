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

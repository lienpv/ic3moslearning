// @vitest-environment jsdom
import React from 'react';
import {it,expect,vi} from 'vitest';
import {render,screen,fireEvent,cleanup} from '@testing-library/react';
import SavedSubmission from './SavedSubmission';
import type {SubmissionJob} from '../../lib/studyClient';
it('shows the frozen chosen answer of the queued attempt without a submit action',()=>{
 Object.defineProperty(HTMLDialogElement.prototype,'showModal',{configurable:true,value(){this.setAttribute('open','');}});Object.defineProperty(HTMLDialogElement.prototype,'close',{configurable:true,value(){this.removeAttribute('open');}});
 const close=vi.fn(),job:SubmissionJob={payload:{attemptId:'old',topicId:'t1',answers:{q1:[1]},machine:'12'},day:'2026-12-17',expiresAt:'2026-12-18T00:00:00+07:00',title:'Bài cũ',state:'expired',attempt:{attemptId:'old',versionId:'v1',status:'active',day:'2026-12-17',expiresAt:'2026-12-18T00:00:00+07:00',now:'2026-12-17T10:00:00+07:00',seed:1,seq:0,answers:{},topic:{id:'t1',test:'Bài cũ',chude:'Thử'},questions:[{id:'q1',qtype:'mc',body:'Chọn thiết bị cũ',required:true,image:null,rows:null,options:[{i:0,text:'Màn hình',image:null},{i:1,text:'Bàn phím',image:null}]}]}};
 render(<SavedSubmission job={job} onClose={close}/>);expect(screen.getByRole('heading',{name:'Bài đã lưu: Bài cũ'})).toBeTruthy();expect(screen.getByText('Bàn phím')).toBeTruthy();expect(screen.queryByRole('button',{name:/Nộp|Gửi/})).toBeNull();fireEvent.click(screen.getByRole('button',{name:'Đóng bản lưu'}));expect(close).toHaveBeenCalledOnce();cleanup();
});
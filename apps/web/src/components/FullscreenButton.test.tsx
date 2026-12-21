// @vitest-environment jsdom
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import FullscreenButton from './FullscreenButton';

const targets=[
 {object:document,key:'fullscreenEnabled'},
 {object:document,key:'fullscreenElement'},
 {object:document,key:'exitFullscreen'},
 {object:document.documentElement,key:'requestFullscreen'},
] as const;
const originals=targets.map(({object,key})=>Object.getOwnPropertyDescriptor(object,key));
let requestFullscreen:ReturnType<typeof vi.fn>;
let exitFullscreen:ReturnType<typeof vi.fn>;

beforeEach(()=>{
 requestFullscreen=vi.fn().mockResolvedValue(undefined);
 exitFullscreen=vi.fn().mockResolvedValue(undefined);
 Object.defineProperty(document,'fullscreenEnabled',{configurable:true,value:true});
 Object.defineProperty(document,'fullscreenElement',{configurable:true,writable:true,value:null});
 Object.defineProperty(document,'exitFullscreen',{configurable:true,value:exitFullscreen});
 Object.defineProperty(document.documentElement,'requestFullscreen',{configurable:true,value:requestFullscreen});
});

afterEach(()=>{
 cleanup();
 targets.forEach(({object,key},index)=>{
  const descriptor=originals[index];
  if(descriptor)Object.defineProperty(object,key,descriptor);
  else Reflect.deleteProperty(object,key);
 });
});

describe('FullscreenButton',()=>{
 it('toggles the browser fullscreen API and follows fullscreenchange',async()=>{
  render(<FullscreenButton/>);
  fireEvent.click(screen.getByRole('button',{name:'Toàn màn hình'}));
  expect(requestFullscreen).toHaveBeenCalledOnce();
  Object.defineProperty(document,'fullscreenElement',{configurable:true,value:document.documentElement});
  document.dispatchEvent(new Event('fullscreenchange'));
  fireEvent.click(await screen.findByRole('button',{name:'Thoát toàn màn hình'}));
  expect(exitFullscreen).toHaveBeenCalledOnce();
 });

 it('shows an explicit message when the browser rejects fullscreen',async()=>{
  requestFullscreen.mockRejectedValue(new Error('Fullscreen denied'));
  render(<FullscreenButton/>);
  fireEvent.click(screen.getByRole('button',{name:'Toàn màn hình'}));
  await waitFor(()=>expect(screen.getByRole('alert').textContent).toBe('Không thể đổi chế độ toàn màn hình.'));
 });

 it('does not render when fullscreen is unavailable',()=>{
  Object.defineProperty(document,'fullscreenEnabled',{configurable:true,value:false});
  render(<FullscreenButton/>);
  expect(screen.queryByRole('button')).toBeNull();
 });
});

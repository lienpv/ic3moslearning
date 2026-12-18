// @vitest-environment jsdom
import React from 'react';
import {it,expect} from 'vitest';
import {render,screen} from '@testing-library/react';
import {BarChart} from './BarChart';

it('gives the largest bar maximum height and leaves zero-height bars at zero',()=>{
 render(<BarChart data={[{label:'A',value:10},{label:'B',value:0},{label:'C',value:5}]}/>);
 const bars=screen.getAllByTestId('bar');
 expect(bars[0].style.height).toBe('100%');
 expect(bars[1].style.height).toBe('0%');
 expect(bars[2].style.height).toBe('50%');
});

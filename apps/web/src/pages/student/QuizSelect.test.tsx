// @vitest-environment jsdom
import React from 'react';
import {afterEach, expect, it, vi} from 'vitest';
import {cleanup, fireEvent, render, screen} from '@testing-library/react';
import QuizSelect from './QuizSelect';
afterEach(cleanup);
const options = [{i: 1, text: 'Bàn phím'}, {i: 0, text: 'Màn hình'}];

it('keeps the menu open on right-click and closes on an outside left-click', () => {
 render(<QuizSelect label="Thiết bị" value={-1} options={options} disabled={false} onChange={vi.fn()}/>);
 const trigger = screen.getByRole('combobox');
 fireEvent.click(trigger);
 expect(fireEvent.contextMenu(screen.getByRole('option', {name: 'Bàn phím'}))).toBe(false);
 fireEvent(document.body, new MouseEvent('pointerdown', {button: 2, bubbles: true}));
 expect(screen.getByRole('listbox')).toBeTruthy();
 expect(trigger.getAttribute('aria-expanded')).toBe('true');
 fireEvent(document.body, new MouseEvent('pointerdown', {button: 0, bubbles: true}));
 expect(screen.queryByRole('listbox')).toBeNull();
});

it('selects original option indices with the keyboard and supports clearing and Escape', () => {
 const change = vi.fn();
 render(<QuizSelect label="Thiết bị" value={-1} options={options} disabled={false} onChange={change}/>);
 const trigger = screen.getByRole('combobox');
 fireEvent.keyDown(trigger, {key: 'ArrowDown'});
 fireEvent.keyDown(trigger, {key: 'Enter'});
 expect(change).toHaveBeenLastCalledWith(1);
 fireEvent.click(trigger);
 fireEvent.click(screen.getByRole('option', {name: '- Chọn -'}));
 expect(change).toHaveBeenLastCalledWith(-1);
 fireEvent.click(trigger);
 fireEvent.keyDown(trigger, {key: 'Escape'});
 expect(screen.queryByRole('listbox')).toBeNull();
 expect(document.activeElement).toBe(trigger);
});

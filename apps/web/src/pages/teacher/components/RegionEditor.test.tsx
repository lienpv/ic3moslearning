// @vitest-environment jsdom
import React from 'react';
import { it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import RegionEditor from './RegionEditor';

vi.mock('./TeacherImagePreview', () => ({
  default: ({ alt, className }: { alt: string; className?: string }) => <img alt={alt} className={className} src="mock.png" />
}));

afterEach(() => cleanup());

it('draws a normalized percentage rectangle even when dragged backwards and clears it', () => {
  const onChange = vi.fn();
  const { rerender } = render(<RegionEditor image="teacher/u/a.png" value={null} onChange={onChange} />);
  const stage = screen.getByLabelText('Khung vẽ vùng đáp án đúng');
  Object.defineProperty(stage, 'getBoundingClientRect', {
    value: () => ({ left: 0, top: 0, width: 200, height: 100, right: 200, bottom: 100 })
  });

  fireEvent.pointerDown(stage, { clientX: 120, clientY: 60, pointerId: 1 });
  fireEvent.pointerMove(stage, { clientX: 20, clientY: 10, pointerId: 1 });
  fireEvent.pointerUp(stage, { clientX: 20, clientY: 10, pointerId: 1 });
  expect(onChange).toHaveBeenCalledWith({ x: 10, y: 10, w: 50, h: 50 });

  rerender(<RegionEditor image="teacher/u/a.png" value={{ x: 10, y: 10, w: 50, h: 50 }} onChange={onChange} />);
  expect(screen.getByTestId('region-box').style.width).toBe('50%');
  fireEvent.click(screen.getByRole('button', { name: 'Xóa vùng' }));
  expect(onChange).toHaveBeenLastCalledWith(null);
});

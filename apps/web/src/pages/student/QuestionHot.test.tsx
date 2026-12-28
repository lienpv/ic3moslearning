// @vitest-environment jsdom
import React from 'react';
import { it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import QuestionHot from './components/QuestionHot';
import HotReview from './components/HotReview';

vi.mock('./PrivateQuizImage', () => ({
  default: ({ alt, className }: { alt: string; className?: string }) => <img alt={alt} className={className} src="mock.png" />
}));

afterEach(() => cleanup());

it('places dots by percentage regardless of image size and removes dot on click', () => {
  const onChange = vi.fn();
  const { rerender } = render(
    <QuestionHot client={{} as any} versionId="v1" image="path.png" dots={[]} onChange={onChange} />
  );
  const stage = screen.getByRole('group', { name: 'Vùng ảnh câu bấm hình' });
  Object.defineProperty(stage, 'getBoundingClientRect', {
    value: () => ({ left: 0, top: 0, width: 200, height: 100, right: 200, bottom: 100 })
  });
  fireEvent.click(stage, { clientX: 100, clientY: 50 });
  expect(onChange).toHaveBeenCalledWith([{ x: 50, y: 50 }]);

  rerender(
    <QuestionHot client={{} as any} versionId="v1" image="path.png" dots={[{ x: 50, y: 50 }]} onChange={onChange} />
  );
  fireEvent.click(screen.getByRole('button', { name: 'Xóa chấm 1' }));
  expect(onChange).toHaveBeenLastCalledWith([]);
});

it('renders correct region and colors dots ok/wrong in review mode', () => {
  render(
    <HotReview
      versionId="v1"
      image="mock.png"
      region={{ x: 10, y: 20, w: 30, h: 40 }}
      dots={[{ x: 25, y: 30 }, { x: 80, y: 80 }]}
    />
  );
  const box = screen.getByTestId('hot-region');
  expect(box.style.left).toBe('10%');
  expect(box.style.width).toBe('30%');
  expect(screen.getByTitle('Chấm đúng').getAttribute('data-state')).toBe('ok');
  expect(screen.getByTitle('Chấm ngoài vùng').getAttribute('data-state')).toBe('wrong');
});

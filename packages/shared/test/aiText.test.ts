import { expect, it } from 'vitest';
import { formatAiText } from '../src/aiText';

it('escapes HTML, formats bold text, bullet lists, and paragraphs safely', () => {
  expect(formatAiText('<script>alert(1)</script>')).toBe('<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>');
  expect(formatAiText('Đây là **từ khóa**')).toBe('<p>Đây là <b>từ khóa</b></p>');
  expect(formatAiText('- Ý một\n- Ý hai\n\nĐoạn kết')).toBe('<ul><li>Ý một</li><li>Ý hai</li></ul><p>Đoạn kết</p>');
  expect(formatAiText('')).toBe('');
});

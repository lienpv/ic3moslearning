import type { HotRegion } from '../../../../packages/shared/src/index.ts';

export interface GeminiPart {
  text?: string;
  inline_data?: { mime_type: string; data: string };
}

export interface PromptQuestion {
  qtype: 'mc' | 'cb' | 'grid' | 'hot' | 'match';
  body: string;
  image: string | null;
  options: { text: string; image?: string | null }[];
  rows: { text: string; correct: string | null; points: number }[] | null;
  answer: number[] | HotRegion;
}

export const SYSTEM_PROMPT = [
  'Bạn là trợ lý ôn tập Tin học tiểu học (IC3 Spark) bằng tiếng Việt ngắn gọn, dễ hiểu.',
  'Trả về đúng định dạng JSON gồm 3 trường bắt buộc: tomtat, chitiet, dapan.',
  '- tomtat: gợi ý ngắn tối đa 40 từ, KHÔNG tiết lộ đáp án đúng.',
  '- chitiet: giải thích 80-130 từ; mỗi phương án khác một dòng bắt đầu bằng "- "; KHÔNG viết câu "đáp án đúng là".',
  '- dapan: nội dung đáp án đúng (nhiều ý thì mỗi ý một dòng).',
  'Tuyệt đối KHÔNG dùng nhãn A, B, C, D vì thứ tự đáp án sẽ bị xáo trộn.',
  'Chỉ dùng **đậm** và dòng bắt đầu bằng "- ".'
].join('\n');

export const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  required: ['tomtat', 'chitiet', 'dapan'],
  properties: {
    tomtat: { type: 'STRING' },
    chitiet: { type: 'STRING' },
    dapan: { type: 'STRING' }
  }
};

export async function buildParts(
  q: PromptQuestion,
  readImage: (path: string) => Promise<{ mime: string; data: string } | null>
): Promise<GeminiPart[]> {
  const lines: string[] = [`Câu hỏi: ${q.body}`];

  if (q.qtype === 'hot') {
    const r = q.answer as HotRegion;
    lines.push('Loại câu hỏi: Bấm vào hình.');
    lines.push(`Vùng đáp án đúng (phần trăm ảnh): x=${r.x}%, y=${r.y}%, rộng=${r.w}%, cao=${r.h}%.`);
  } else if (q.qtype === 'match') {
    lines.push('Loại câu hỏi: Ghép nối (kéo ghép 2 cột thành cặp đúng).');
    lines.push('Các cặp ghép đúng:');
    for (const row of q.rows || []) {
      if (!row.correct) continue;
      lines.push(`- ${row.text} → ${row.correct}`);
    }
  } else if (q.qtype === 'grid') {
    lines.push('Loại câu hỏi: Nối/chọn bảng.');
    lines.push('Các cột: ' + q.options.map(o => o.text).join(' | '));
    lines.push('Các dòng và đáp án đúng:');
    for (const row of q.rows || []) {
      if (!row.correct) continue;
      lines.push(`- ${row.text} → ${row.correct}`);
    }
  } else {
    lines.push(`Loại câu hỏi: ${q.qtype === 'cb' ? 'Chọn nhiều đáp án' : 'Chọn một đáp án'}.`);
    lines.push('Các lựa chọn:');
    for (const opt of q.options) {
      lines.push(`- ${opt.text}`);
    }
    const keys = Array.isArray(q.answer) ? q.answer : [];
    const correctTexts = keys.map(idx => q.options[idx]?.text).filter(Boolean);
    if (correctTexts.length) {
      lines.push('Đáp án đúng:');
      for (const text of correctTexts) {
        lines.push(`- ${text}`);
      }
    }
  }

  const parts: GeminiPart[] = [{ text: lines.join('\n') }];
  const imagePaths: string[] = [];
  if (q.image) imagePaths.push(q.image);
  for (const opt of q.options) {
    if (opt.image && imagePaths.length < 6) imagePaths.push(opt.image);
  }

  for (const path of imagePaths.slice(0, 6)) {
    try {
      const img = await readImage(path);
      if (img && img.data && img.mime) {
        parts.push({ inline_data: { mime_type: img.mime, data: img.data } });
      }
    } catch {
      // Skip unreadable image rather than crashing prompt generation.
    }
  }

  return parts;
}

export interface AiResult {
  summary: string;
  detail: string;
  answer: string;
}

const MAX_LEN = 1500;

function toText(value: unknown): string {
  if (typeof value === 'string') return value.trim().slice(0, MAX_LEN);
  if (Array.isArray(value)) {
    return value
      .map(item => (typeof item === 'string' ? item.trim() : String(item ?? '').trim()))
      .filter(Boolean)
      .join('\n')
      .slice(0, MAX_LEN);
  }
  return '';
}

export function parseAi(text: string): AiResult {
  const raw = (text ?? '').trim();
  if (!raw) return { summary: '', detail: '', answer: '' };

  const unfenced = raw
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    const parsed = JSON.parse(unfenced);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const obj = parsed as Record<string, unknown>;
      return {
        summary: toText(obj.tomtat ?? obj.summary),
        detail: toText(obj.chitiet ?? obj.detail),
        answer: toText(obj.dapan ?? obj.answer)
      };
    }
  } catch {
    // Fallback below keeps raw text safely truncated as detail.
  }

  return {
    summary: '',
    detail: raw.slice(0, MAX_LEN),
    answer: ''
  };
}

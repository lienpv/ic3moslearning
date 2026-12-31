import { useEffect, useRef, useState } from 'react';
import { Loader2, Sparkles } from 'lucide-react';
import { formatAiText } from '../../../../../../packages/shared/src';
import { apiFetch, ApiError } from '../../../lib/api';
import AiModal from './AiModal';

interface AiData {
  summary: string;
  detail: string;
  answer: string;
}

interface Props {
  questionId: string;
  attemptId: string;
  available: boolean;
  allowed: boolean;
}

const cache = new Map<string, AiData>();

export default function AiBox({ questionId, attemptId, available, allowed }: Props) {
  const key = `${attemptId}:${questionId}`;
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<AiData | null>(() => (allowed ? cache.get(key) || null : null));
  const [error, setError] = useState('');
  const [unavailable, setUnavailable] = useState(false);
  const [open, setOpen] = useState(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    if (!allowed) {
      setData(null);
      setOpen(false);
      setError('');
      setUnavailable(false);
      cache.delete(key);
      return;
    }
    setData(cache.get(key) || null);
    setOpen(false);
    setError('');
    setUnavailable(false);
  }, [key, allowed, available]);

  if (!allowed) return null;

  async function askAi() {
    if (loading) return;
    if (!available) {
      setError('');
      setUnavailable(true);
      return;
    }
    const hit = cache.get(key);
    if (hit) { setData(hit); return; }
    setLoading(true);
    setError('');
    setUnavailable(false);
    try {
      const value = await apiFetch<AiData>(
        `/api/student/questions/${encodeURIComponent(questionId)}/ai?attemptId=${encodeURIComponent(attemptId)}`
      );
      cache.set(key, value);
      if (mounted.current) setData(value);
    } catch (e) {
      if (mounted.current) {
        if (e instanceof ApiError && e.status === 404) {
          setUnavailable(true);
        } else {
          setError(e instanceof Error ? e.message : 'Chưa lấy được gợi ý AI.');
        }
      }
    } finally {
      if (mounted.current) setLoading(false);
    }
  }

  return (
    <div className="study-ai-box">
      {!data && (
        <button type="button" className="study-ai-btn" disabled={loading} onClick={() => void askAi()}>
          {loading ? <Loader2 size={18} className="spinning" aria-hidden="true" /> : <Sparkles size={18} aria-hidden="true" />}
          {loading ? 'Đang hỏi AI, em chờ một chút nhé...' : '✨ AI'}
        </button>
      )}
      {unavailable && <p role="status" className="study-ai-empty">Câu hỏi này chưa được tạo lời giải AI. Em hãy hỏi thầy cô nhé.</p>}
      {error && <p role="alert" className="study-ai-error">{error}</p>}
      {data && (
        <div className="study-ai-card">
          {data.summary ? (
            <div className="study-ai-summary" dangerouslySetInnerHTML={{ __html: formatAiText(data.summary) }} />
          ) : (
            <p className="study-ai-summary">Bấm nút bên dưới để xem lời giải.</p>
          )}
          <div className="study-ai-card-footer">
            <button type="button" className="study-blue-button" onClick={() => setOpen(true)}>Xem chi tiết</button>
            <small>AI gợi ý, em hỏi thầy cô nếu chưa rõ.</small>
          </div>
          <AiModal open={open} detail={data.detail} answer={data.answer} onClose={() => setOpen(false)} />
        </div>
      )}
    </div>
  );
}

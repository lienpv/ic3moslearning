import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Loader2, Sparkles, X } from 'lucide-react';
import { formatAiText } from '../../../../../../packages/shared/src';
import { apiFetch, ApiError } from '../../../lib/api';
import {
  aiCacheKey,
  clearAiExplanationCache,
  readCachedAiExplanation,
  writeCachedAiExplanation,
  type AiCachedData
} from '../../../lib/aiCache';

interface Props {
  questionId: string;
  attemptId: string;
  versionId?: string;
  available: boolean;
  allowed: boolean;
  drawerContainer?: HTMLElement | null;
}

export default function AiBox({ questionId, attemptId, versionId, available, allowed, drawerContainer }: Props) {
  const attemptKey = `${attemptId}:${questionId}`;
  const cacheKey = aiCacheKey(versionId, attemptId, questionId);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<AiCachedData | null>(null);
  const [error, setError] = useState('');
  const [unavailable, setUnavailable] = useState(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    if (!allowed) {
      setDrawerOpen(false);
      setDetailOpen(false);
      setData(null);
      setError('');
      setUnavailable(false);
      clearAiExplanationCache();
      return;
    }
    setDrawerOpen(false);
    setDetailOpen(false);
    setData(null);
    setError('');
    setUnavailable(false);
  }, [attemptKey, cacheKey, allowed, available]);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerOpen]);

  if (!allowed) return null;

  async function loadAi() {
    if (loading) return;
    if (!available) {
      setError('');
      setData(null);
      setUnavailable(true);
      return;
    }
    const hit = readCachedAiExplanation(cacheKey);
    if (hit) {
      setUnavailable(false);
      setError('');
      setData(hit);
      return;
    }
    setLoading(true);
    setError('');
    setUnavailable(false);
    try {
      const value = await apiFetch<AiCachedData>(
        `/api/student/questions/${encodeURIComponent(questionId)}/ai?attemptId=${encodeURIComponent(attemptId)}`
      );
      writeCachedAiExplanation(cacheKey, value);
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

  function toggleDrawer() {
    if (drawerOpen) {
      setDrawerOpen(false);
      return;
    }
    setDrawerOpen(true);
    setDetailOpen(false);
    void loadAi();
  }

  const drawer = drawerOpen ? (
    <>
      <div className="study-ai-backdrop" aria-hidden="true" onClick={() => setDrawerOpen(false)} />
      <aside className="study-ai-drawer" aria-label="Trợ giúp AI">
      <header className="study-ai-drawer-header">
        <span className="study-ai-drawer-title">
          <Sparkles size={17} aria-hidden="true" />
          <b>Trợ giúp AI</b>
        </span>
        <button type="button" className="study-ai-drawer-close" aria-label="Đóng trợ giúp AI" onClick={() => setDrawerOpen(false)}>
          <X size={20} />
        </button>
      </header>
      <div className="study-ai-drawer-body">
        {loading && (
          <p className="study-ai-loading" role="status">
            <Loader2 size={18} className="spinning" aria-hidden="true" />
            <span>Đang tải gợi ý AI, em chờ một chút nhé…</span>
          </p>
        )}
        {!loading && unavailable && (
          <p role="status" className="study-ai-empty">
            Câu hỏi này chưa được tạo lời giải AI. Em hãy hỏi thầy cô nhé.
          </p>
        )}
        {!loading && error && (
          <div className="study-ai-error-wrap">
            <p role="alert" className="study-ai-error">{error}</p>
            <button type="button" className="study-blue-button" onClick={() => void loadAi()}>Thử lại</button>
          </div>
        )}
        {!loading && data && (
          <div className="study-ai-drawer-content">
            <div className="study-ai-summary-card">
              <p className="study-ai-section-label">Gợi ý nhanh</p>
              {data.summary ? (
                <div className="study-ai-summary" dangerouslySetInnerHTML={{ __html: formatAiText(data.summary) }} />
              ) : (
                <p className="study-ai-summary">Bấm nút bên dưới để xem lời giải chi tiết.</p>
              )}
              {!detailOpen && (
                <button type="button" className="study-blue-button" onClick={() => setDetailOpen(true)}>
                  Xem chi tiết
                </button>
              )}
            </div>
            {detailOpen && (
              <>
                <div className="study-ai-detail-card">
                  <h3>Lời giải chi tiết</h3>
                  <div className="study-ai-detail" dangerouslySetInnerHTML={{ __html: formatAiText(data.detail) }} />
                </div>
                {data.answer && (
                  <div className="study-ai-answer">
                    <h3>Đáp án</h3>
                    <div dangerouslySetInnerHTML={{ __html: formatAiText(data.answer) }} />
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>
      <footer className="study-ai-drawer-footer">
        <small>AI gợi ý, em hỏi thầy cô nếu chưa rõ.</small>
        <button type="button" className="study-blue-button" onClick={() => setDrawerOpen(false)}>Đóng</button>
      </footer>
      </aside>
    </>
  ) : null;

  return (
    <>
      <button
        type="button"
        className={'study-ai-trigger' + (drawerOpen ? ' is-open' : '')}
        aria-expanded={drawerOpen}
        aria-label="Trợ giúp AI"
        onClick={toggleDrawer}
      >
        <Sparkles size={15} aria-hidden="true" />
        <span>AI</span>
      </button>
      {drawer && (drawerContainer ? createPortal(drawer, drawerContainer) : drawer)}
    </>
  );
}

import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { formatAiText } from '../../../../../../packages/shared/src';

interface Props {
  open: boolean;
  detail: string;
  answer: string;
  onClose: () => void;
}

export default function AiModal({ open, detail, answer, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (open) {
      if (typeof node.showModal === 'function' && !node.open) node.showModal();
      else node.setAttribute('open', '');
    } else if (node.open && typeof node.close === 'function') {
      node.close();
    }
  }, [open]);

  if (!open) return null;

  return (
    <dialog
      ref={ref}
      className="study-ai-modal"
      aria-label="Lời giải chi tiết AI"
      onCancel={e => { e.preventDefault(); onClose(); }}
      onClick={e => { if (e.target === ref.current) onClose(); }}
    >
      <header className="study-ai-modal-header">
        <h2>Lời giải chi tiết</h2>
        <button type="button" aria-label="Đóng" onClick={onClose}><X size={22} /></button>
      </header>
      <div
        className="study-ai-detail"
        dangerouslySetInnerHTML={{ __html: formatAiText(detail) }}
      />
      {answer && (
        <div className="study-ai-answer">
          <h3>Đáp án</h3>
          <div dangerouslySetInnerHTML={{ __html: formatAiText(answer) }} />
        </div>
      )}
      <footer className="study-ai-modal-footer">
        <button type="button" className="study-blue-button" onClick={onClose}>Đóng</button>
      </footer>
    </dialog>
  );
}

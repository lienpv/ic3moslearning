import { useRef, useState, type PointerEvent } from 'react';
import { Trash2 } from 'lucide-react';
import type { HotRegion } from '../../../../../../packages/shared/src';
import TeacherImagePreview from './TeacherImagePreview';
import { Button } from '../../../components/ui/button';

interface Props {
  image: string;
  value: HotRegion | null;
  disabled?: boolean;
  readOnly?: boolean;
  onChange: (region: HotRegion | null) => void;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const clamp = (n: number) => Math.min(100, Math.max(0, n));

export default function RegionEditor({ image, value, disabled = false, readOnly = false, onChange }: Props) {
  const stageRef = useRef<HTMLDivElement>(null);
  const startRef = useRef<{ x: number; y: number } | null>(null);
  const [draft, setDraft] = useState<HotRegion | null>(null);

  function toPercent(clientX: number, clientY: number) {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect || !rect.width || !rect.height) return null;
    return {
      x: round2(clamp(((clientX - rect.left) / rect.width) * 100)),
      y: round2(clamp(((clientY - rect.top) / rect.height) * 100))
    };
  }

  function buildRegion(a: { x: number; y: number }, b: { x: number; y: number }): HotRegion {
    const x = round2(clamp(Math.min(a.x, b.x)));
    const y = round2(clamp(Math.min(a.y, b.y)));
    const right = round2(clamp(Math.max(a.x, b.x)));
    const bottom = round2(clamp(Math.max(a.y, b.y)));
    return { x, y, w: round2(right - x), h: round2(bottom - y) };
  }

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (disabled || readOnly) return;
    const point = toPercent(event.clientX, event.clientY);
    if (!point) return;
    event.preventDefault();
    startRef.current = point;
    setDraft({ x: point.x, y: point.y, w: 0, h: 0 });
    event.currentTarget.setPointerCapture?.(event.pointerId);
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!startRef.current || disabled || readOnly) return;
    const point = toPercent(event.clientX, event.clientY);
    if (!point) return;
    setDraft(buildRegion(startRef.current, point));
  }

  function onPointerUp(event: PointerEvent<HTMLDivElement>) {
    if (!startRef.current) return;
    const point = toPercent(event.clientX, event.clientY);
    const start = startRef.current;
    startRef.current = null;
    setDraft(null);
    if (!point || disabled || readOnly) return;
    const next = buildRegion(start, point);
    if (next.w > 0 && next.h > 0) onChange(next);
  }

  const shown = draft ?? value;

  return (
    <div className="qf-region-editor">
      {!readOnly && <p className="qf-helper-text">Kéo chuột (hoặc chạm kéo) trên ảnh để vẽ một vùng đáp án đúng. Vẽ lại sẽ thay thế vùng cũ.</p>}
      <div
        ref={stageRef}
        className={'qf-region-stage' + (disabled || readOnly ? ' is-readonly' : '')}
        aria-label="Khung vẽ vùng đáp án đúng"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => { startRef.current = null; setDraft(null); }}
      >
        <TeacherImagePreview path={image} alt="Ảnh câu bấm hình" className="qf-region-image" />
        {shown && (shown.w > 0 || shown.h > 0) && (
          <div
            className="qf-region-box"
            data-testid="region-box"
            style={{ left: `${shown.x}%`, top: `${shown.y}%`, width: `${shown.w}%`, height: `${shown.h}%` }}
          />
        )}
      </div>
      <div className="qf-region-footer">
        <span className="qf-region-coords">
          {value ? `Vùng đúng: x=${value.x}%, y=${value.y}%, w=${value.w}%, h=${value.h}%` : 'Chưa vẽ vùng đáp án đúng.'}
        </span>
        {!readOnly && value && (
          <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => onChange(null)}>
            <Trash2 size={14} />Xóa vùng
          </Button>
        )}
      </div>
    </div>
  );
}

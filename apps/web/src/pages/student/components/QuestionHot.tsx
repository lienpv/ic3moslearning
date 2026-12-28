import { useRef, useState } from 'react';
import type { Dot } from '../../../../../../packages/shared/src';
import type { StudyClient } from '../../../lib/studyClient';
import PrivateQuizImage from '../PrivateQuizImage';

interface Props {
  client: StudyClient;
  versionId: string;
  image: string;
  dots: Dot[];
  disabled?: boolean;
  onChange: (dots: Dot[]) => void;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const clamp = (n: number) => Math.min(100, Math.max(0, n));

export default function QuestionHot({ client, versionId, image, dots, disabled = false, onChange }: Props) {
  const stageRef = useRef<HTMLDivElement>(null);
  const [limitError, setLimitError] = useState('');

  function handlePlace(clientX: number, clientY: number) {
    if (disabled || !stageRef.current) return;
    if (dots.length >= 50) {
      setLimitError('Tối đa 50 chấm cho mỗi câu.');
      return;
    }
    const rect = stageRef.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = round2(clamp(((clientX - rect.left) / rect.width) * 100));
    const y = round2(clamp(((clientY - rect.top) / rect.height) * 100));
    setLimitError('');
    onChange([...dots, { x, y }]);
  }

  return (
    <div className="study-hot">
      <p className="study-hot-hint">Bấm vào đúng chỗ em chọn. Bấm vào chấm để xóa.</p>
      <div
        ref={stageRef}
        className={'study-hot-stage' + (disabled ? ' is-disabled' : '')}
        role="group"
        aria-label="Vùng ảnh câu bấm hình"
        onClick={event => handlePlace(event.clientX, event.clientY)}
      >
        <PrivateQuizImage
          client={client}
          versionId={versionId}
          path={image}
          alt="Ảnh câu bấm hình"
          className="study-hot-image"
        />
        {dots.map((dot, index) => (
          <button
            key={index + ':' + dot.x + ':' + dot.y}
            type="button"
            className="study-hot-dot"
            disabled={disabled}
            aria-label={`Xóa chấm ${index + 1}`}
            style={{ left: `${dot.x}%`, top: `${dot.y}%` }}
            onClick={event => {
              event.stopPropagation();
              if (disabled) return;
              setLimitError('');
              onChange(dots.filter((_, i) => i !== index));
            }}
          />
        ))}
      </div>
      <div className="study-hot-meta">
        <span>Đã chọn: <b>{dots.length}</b> chấm</span>
        {limitError && <span role="alert" className="form-error">{limitError}</span>}
      </div>
    </div>
  );
}

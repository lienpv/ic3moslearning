import type { Dot, HotRegion } from '../../../../../../packages/shared/src';
import type { StudyClient } from '../../../lib/studyClient';
import PrivateQuizImage from '../PrivateQuizImage';

interface Props {
  client?: StudyClient;
  versionId: string;
  image: string;
  region: HotRegion;
  dots: Dot[];
}

export default function HotReview({ client, versionId, image, region, dots }: Props) {
  return (
    <div className="study-hot study-hot-review">
      <div className="study-hot-stage is-readonly">
        {client ? (
          <PrivateQuizImage client={client} versionId={versionId} path={image} alt="Ảnh xem lại câu bấm hình" className="study-hot-image" />
        ) : (
          <img src={image} alt="Ảnh xem lại câu bấm hình" className="study-hot-image" />
        )}
        <div
          className="study-hot-region"
          data-testid="hot-region"
          aria-label="Vùng đáp án đúng"
          style={{ left: `${region.x}%`, top: `${region.y}%`, width: `${region.w}%`, height: `${region.h}%` }}
        />
        {dots.map((dot, index) => {
          const ok =
            dot.x >= region.x && dot.x <= region.x + region.w &&
            dot.y >= region.y && dot.y <= region.y + region.h;
          return (
            <span
              key={index + ':' + dot.x + ':' + dot.y}
              className={'study-hot-dot ' + (ok ? 'is-ok' : 'is-wrong')}
              data-state={ok ? 'ok' : 'wrong'}
              title={ok ? 'Chấm đúng' : 'Chấm ngoài vùng'}
              style={{ left: `${dot.x}%`, top: `${dot.y}%` }}
            />
          );
        })}
      </div>
    </div>
  );
}

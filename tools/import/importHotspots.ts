import type { HotRegion } from '../../packages/shared/src/index';
import { isValidHotRegion } from '../../packages/shared/src/index';

export interface LegacyHotspotEntry {
  q?: string;
  id?: string | number;
  opt?: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LegacyHotspotTopicFile {
  topicId: string;
  regions: LegacyHotspotEntry[];
}

export interface TargetHotQuestion {
  id: string;
  legacyId: string | null;
  body: string;
  qtype: string;
}

export interface HotspotMatchResult {
  matched: { questionId: string; topicId: string; region: HotRegion; sourceOpt?: string }[];
  errors: { topicId: string; entry: LegacyHotspotEntry; reason: string }[];
}

const norm = (value: string | undefined | null) => (value ?? '').normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();

export function matchHotspotRegions(
  questions: TargetHotQuestion[],
  file: LegacyHotspotTopicFile
): HotspotMatchResult {
  const matched: HotspotMatchResult['matched'] = [];
  const errors: HotspotMatchResult['errors'] = [];
  const seenQuestionIds = new Set<string>();

  for (const entry of file.regions || []) {
    const region: HotRegion = { x: entry.x, y: entry.y, w: entry.w, h: entry.h };
    if (!isValidHotRegion(region)) {
      errors.push({ topicId: file.topicId, entry, reason: 'Tọa độ vùng bấm không hợp lệ.' });
      continue;
    }

    let candidates: TargetHotQuestion[] = [];
    const entryId = entry.id !== undefined && entry.id !== null ? String(entry.id).trim() : '';
    if (entryId) {
      candidates = questions.filter(q => (q.legacyId ?? '').trim() === entryId);
    } else if (entry.q) {
      const targetBody = norm(entry.q);
      candidates = questions.filter(q => norm(q.body) === targetBody);
    }

    if (candidates.length === 0) {
      errors.push({ topicId: file.topicId, entry, reason: 'Không tìm thấy câu hỏi khớp.' });
      continue;
    }
    if (candidates.length > 1) {
      errors.push({ topicId: file.topicId, entry, reason: 'Có nhiều hơn một câu hỏi khớp; từ chối gán tự động.' });
      continue;
    }
    const target = candidates[0];
    if (seenQuestionIds.has(target.id)) {
      errors.push({ topicId: file.topicId, entry, reason: 'Trùng nhiều vùng bấm cho cùng một câu hỏi.' });
      continue;
    }
    seenQuestionIds.add(target.id);
    matched.push({ questionId: target.id, topicId: file.topicId, region, sourceOpt: entry.opt });
  }

  return { matched, errors };
}

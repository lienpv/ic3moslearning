export interface LegacyAiRecord {
  sourceKey: string;
  topicId: string;
  qid: string;
  ver: string;
  expectedVer?: string;
  s?: string;
  d?: string;
  a?: string;
  at?: string;
}

export interface TargetAiQuestion {
  id: string;
  topicId: string;
  legacyId: string | null;
  contentHash: string;
}

export interface AiImportReport {
  matched: {
    questionId: string;
    topicId: string;
    summary: string;
    detail: string;
    answer: string;
    versionHash: string;
    model: 'legacy';
  }[];
  skipped: {
    sourceKey: string;
    topicId: string;
    qid: string;
    reason: string;
  }[];
}

export function matchLegacyAiExplanations(
  questions: TargetAiQuestion[],
  records: LegacyAiRecord[]
): AiImportReport {
  const matched: AiImportReport['matched'] = [];
  const skipped: AiImportReport['skipped'] = [];
  const seen = new Set<string>();

  for (const row of records) {
    if (!row.expectedVer || row.ver !== row.expectedVer) {
      skipped.push({ sourceKey: row.sourceKey, topicId: row.topicId, qid: row.qid, reason: 'Lệch hoặc thiếu expectedVer của câu hỏi.' });
      continue;
    }
    const detail = (row.d ?? '').trim();
    if (!detail) {
      skipped.push({ sourceKey: row.sourceKey, topicId: row.topicId, qid: row.qid, reason: 'Thiếu nội dung lời giải chi tiết.' });
      continue;
    }
    const target = questions.filter(q => q.topicId === row.topicId && (q.legacyId ?? '').trim() === String(row.qid).trim());
    if (target.length !== 1) {
      skipped.push({ sourceKey: row.sourceKey, topicId: row.topicId, qid: row.qid, reason: target.length === 0 ? 'Không tìm thấy câu hỏi khớp.' : 'Khớp nhiều câu hỏi trong bộ đề.' });
      continue;
    }
    const q = target[0];
    if (seen.has(q.id)) {
      skipped.push({ sourceKey: row.sourceKey, topicId: row.topicId, qid: row.qid, reason: 'Trùng lời giải cho cùng một câu hỏi.' });
      continue;
    }
    seen.add(q.id);
    matched.push({
      questionId: q.id,
      topicId: row.topicId,
      summary: (row.s ?? '').trim().slice(0, 1500),
      detail: detail.slice(0, 1500),
      answer: (row.a ?? '').trim().slice(0, 1500),
      versionHash: q.contentHash,
      model: 'legacy'
    });
  }

  return { matched, skipped };
}

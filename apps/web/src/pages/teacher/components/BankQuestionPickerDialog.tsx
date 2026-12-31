import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Image as ImageIcon, Search, Shuffle, X } from 'lucide-react';
import type { BankSourceQuestion, BankTest, QuestionBankCatalog } from '../../../../../../packages/shared/src/questionBank';
import type { TeacherTopic } from '../../../../../../packages/shared/src/teacherCatalog';
import { apiFetch, ApiError } from '../../../lib/api';
import { contentPath, editableQuestionIssue, type TeacherQuestionRow } from '../../../lib/teacherContentClient';
import {
  QUESTION_TYPE_META,
  QUESTION_TYPE_ORDER,
  deselectType,
  normalizeText,
  pickRandomQuestionIds,
  questionContentSignature,
  selectAllEligible,
  summarizeByType,
  toggleTypeSelection,
} from '../../../lib/questionPicker';
import { Button } from '../../../components/ui/button';
import EditorDialog from './EditorDialog';

interface Props {
  topic: TeacherTopic;
  version: number;
  existingQuestions: TeacherQuestionRow[];
  onClose: () => void;
  onImported: (added: number) => void;
}

const SCOPE_LABELS: Record<'private' | 'school' | 'system', string> = {
  private: 'Riêng',
  school: 'Trong trường',
  system: 'Toàn hệ thống',
};

const MAX_IMPORT = 300;
const formatPoints = (value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/\.?0+$/, ''));
const isUnknownError = (error: unknown) => !(error instanceof ApiError) || error.status === 0 || error.status >= 500 || error.status === 429;

function SubjectCheckbox({
  checked,
  indeterminate,
  ariaLabel,
  onChange,
}: {
  checked: boolean;
  indeterminate: boolean;
  ariaLabel: string;
  onChange: (checked: boolean) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = indeterminate;
  }, [indeterminate]);
  return (
    <input
      ref={ref}
      type="checkbox"
      aria-label={ariaLabel}
      checked={checked}
      onChange={event => onChange(event.target.checked)}
    />
  );
}

export default function BankQuestionPickerDialog({ topic, version, existingQuestions, onClose, onImported }: Props) {
  const [bank, setBank] = useState<QuestionBankCatalog | null>(null);
  const [bankLoading, setBankLoading] = useState(true);
  const [bankError, setBankError] = useState('');

  const [scopeFilter, setScopeFilter] = useState<'' | 'system' | 'school' | 'private'>('');
  const [programFilter, setProgramFilter] = useState('');
  const [sourceSearch, setSourceSearch] = useState('');
  const [expandedSubjects, setExpandedSubjects] = useState<Set<string>>(() => new Set());
  const [selectedTopicIds, setSelectedTopicIds] = useState<string[]>([]);

  const [questionsByTopic, setQuestionsByTopic] = useState<Record<string, BankSourceQuestion[]>>({});
  const questionsByTopicRef = useRef<Record<string, BankSourceQuestion[]>>({});
  const [loadingTopics, setLoadingTopics] = useState(false);
  const [sourceError, setSourceError] = useState('');
  const fetchSeq = useRef(0);

  const [questionSearch, setQuestionSearch] = useState('');
  const [viewMode, setViewMode] = useState<'all' | 'non_dup' | 'selected'>('all');
  const [randomCount, setRandomCount] = useState('10');
  const [pickerNotice, setPickerNotice] = useState('');
  const [expandedAnswers, setExpandedAnswers] = useState<Set<string>>(() => new Set());

  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const pendingImport = useRef<{ requestId: string; questionIds: string[] } | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      fetchSeq.current++;
    };
  }, []);

  useEffect(() => {
    let active = true;
    setBankLoading(true);
    setBankError('');
    void apiFetch<QuestionBankCatalog>('/api/teacher/question-bank')
      .then(catalog => {
        if (!active) return;
        setBank(catalog);
      })
      .catch(error => {
        if (active) setBankError(error instanceof Error ? error.message : 'Chưa tải được ngân hàng đề.');
      })
      .finally(() => {
        if (active) setBankLoading(false);
      });
    return () => {
      active = false;
    };
  }, [topic.id, topic.grade]);

  const eligibleTests = useMemo<BankTest[]>(() => {
    if (!bank) return [];
    return bank.tests.filter(test => test.grade === topic.grade && test.id !== topic.id && test.questions > 0);
  }, [bank, topic.grade, topic.id]);

  const availablePrograms = useMemo(() => {
    if (!bank) return [];
    const allowed = new Set(
      eligibleTests
        .filter(test => !scopeFilter || test.effectiveScope === scopeFilter)
        .map(test => test.programId)
    );
    return bank.programs.filter(program => allowed.has(program.id));
  }, [bank, eligibleTests, scopeFilter]);

  const effectiveProgramFilter = useMemo(() => {
    if (!programFilter) return '';
    return availablePrograms.some(program => program.id === programFilter) ? programFilter : '';
  }, [programFilter, availablePrograms]);

  const visibleSourceGroups = useMemo(() => {
    const query = normalizeText(sourceSearch);
    const filtered = eligibleTests.filter(test => {
      if (scopeFilter && test.effectiveScope !== scopeFilter) return false;
      if (effectiveProgramFilter && test.programId !== effectiveProgramFilter) return false;
      if (query) {
        const haystack = normalizeText(`${test.subject} ${test.title} ${test.programTitle}`);
        if (!haystack.includes(query)) return false;
      }
      return true;
    });

    const grouped = new Map<string, { subjectId: string; subject: string; programTitle: string; tests: BankTest[]; totalQuestions: number }>();
    for (const test of filtered) {
      const current = grouped.get(test.subjectId);
      if (current) {
        current.tests.push(test);
        current.totalQuestions += test.questions;
      } else {
        grouped.set(test.subjectId, {
          subjectId: test.subjectId,
          subject: test.subject,
          programTitle: test.programTitle,
          tests: [test],
          totalQuestions: test.questions,
        });
      }
    }
    return [...grouped.values()].sort((a, b) => a.subject.localeCompare(b.subject, 'vi'));
  }, [eligibleTests, scopeFilter, effectiveProgramFilter, sourceSearch]);

  useEffect(() => {
    const missing = selectedTopicIds.filter(id => !(id in questionsByTopicRef.current));
    if (missing.length === 0) return;
    const seq = ++fetchSeq.current;
    setLoadingTopics(true);
    setSourceError('');
    void apiFetch<{ questions: BankSourceQuestion[] }>('/api/teacher/question-bank/source-questions', {
      method: 'POST',
      body: JSON.stringify({ grade: topic.grade, topicIds: missing }),
    })
      .then(response => {
        if (!mounted.current || seq !== fetchSeq.current) return;
        const grouped: Record<string, BankSourceQuestion[]> = {};
        for (const id of missing) grouped[id] = [];
        for (const question of response.questions || []) {
          if (!grouped[question.topicId]) grouped[question.topicId] = [];
          grouped[question.topicId].push(question);
        }
        const merged = { ...questionsByTopicRef.current, ...grouped };
        questionsByTopicRef.current = merged;
        setQuestionsByTopic(merged);
      })
      .catch(error => {
        if (!mounted.current || seq !== fetchSeq.current) return;
        setSourceError(error instanceof Error ? error.message : 'Chưa tải được câu hỏi từ bộ đề đã chọn.');
      })
      .finally(() => {
        if (mounted.current && seq === fetchSeq.current) setLoadingTopics(false);
      });
  }, [selectedTopicIds, topic.grade]);

  function clearPendingImport() {
    pendingImport.current = null;
    setSubmitError('');
  }

  function updateSourceTopics(nextTopicIds: string[]) {
    clearPendingImport();
    setPickerNotice('');
    setSelectedTopicIds(nextTopicIds);
    const activeSet = new Set(nextTopicIds);
    setSelectedIds(prev => {
      const next = new Set<string>();
      for (const topicId of activeSet) {
        for (const q of questionsByTopicRef.current[topicId] || []) {
          if (prev.has(q.id)) next.add(q.id);
        }
      }
      return next;
    });
  }

  function toggleSubjectTopics(tests: BankTest[], checked: boolean) {
    const ids = tests.map(t => t.id);
    if (checked) {
      updateSourceTopics([...new Set([...selectedTopicIds, ...ids])]);
    } else {
      const removeSet = new Set(ids);
      updateSourceTopics(selectedTopicIds.filter(id => !removeSet.has(id)));
    }
  }

  function toggleSingleTopic(topicId: string, checked: boolean) {
    if (checked) {
      if (!selectedTopicIds.includes(topicId)) updateSourceTopics([...selectedTopicIds, topicId]);
    } else {
      updateSourceTopics(selectedTopicIds.filter(id => id !== topicId));
    }
  }

  const existingSignatures = useMemo(() => {
    const set = new Set<string>();
    for (const q of existingQuestions) {
      if (q.qtype !== 'unsupported') {
        set.add(questionContentSignature(q));
      }
    }
    return set;
  }, [existingQuestions]);

  const loadedQuestions = useMemo(() => {
    const items: (BankSourceQuestion & { duplicate: boolean; issue: string | null })[] = [];
    for (const topicId of selectedTopicIds) {
      for (const q of questionsByTopic[topicId] || []) {
        const issue = editableQuestionIssue(q);
        const duplicate = issue === null && existingSignatures.has(questionContentSignature(q));
        items.push({ ...q, duplicate, issue });
      }
    }
    return items;
  }, [selectedTopicIds, questionsByTopic, existingSignatures]);

  const filteredQuestions = useMemo(() => {
    const query = normalizeText(questionSearch);
    return loadedQuestions.filter(q => {
      if (viewMode === 'non_dup' && q.duplicate) return false;
      if (viewMode === 'selected' && !selectedIds.has(q.id)) return false;
      if (query) {
        const haystack = normalizeText(`${q.body} ${q.subject} ${q.topicTitle}`);
        if (!haystack.includes(query)) return false;
      }
      return true;
    });
  }, [loadedQuestions, questionSearch, viewMode, selectedIds]);

  const filteredSelectableMeta = useMemo(
    () => filteredQuestions.map(q => ({ id: q.id, qtype: q.qtype, selectable: q.issue === null, duplicate: q.duplicate })),
    [filteredQuestions]
  );

  const selectedOrderedQuestions = useMemo(
    () => loadedQuestions.filter(q => selectedIds.has(q.id) && q.issue === null),
    [loadedQuestions, selectedIds]
  );

  const selectedTypeSummary = useMemo(() => summarizeByType(selectedOrderedQuestions), [selectedOrderedQuestions]);

  const filteredTypeStats = useMemo(() => {
    return QUESTION_TYPE_ORDER.map(qtype => {
      const ofType = filteredQuestions.filter(q => q.qtype === qtype);
      const eligible = ofType.filter(q => q.issue === null && !q.duplicate);
      const selectedCount = ofType.filter(q => selectedIds.has(q.id)).length;
      const allEligibleSelected = eligible.length > 0 && eligible.every(q => selectedIds.has(q.id));
      return {
        qtype,
        label: QUESTION_TYPE_META[qtype].label,
        total: ofType.length,
        eligible: eligible.length,
        selectedCount,
        allEligibleSelected,
      };
    }).filter(stat => stat.total > 0);
  }, [filteredQuestions, selectedIds]);

  const filteredEligibleNonDupIds = useMemo(
    () => filteredQuestions.filter(q => q.issue === null && !q.duplicate).map(q => q.id),
    [filteredQuestions]
  );

  function handleRandomPick() {
    const requested = Number(randomCount);
    if (!Number.isFinite(requested) || requested < 1) {
      setPickerNotice('Hãy nhập số câu ngẫu nhiên lớn hơn 0.');
      return;
    }
    const picked = pickRandomQuestionIds(filteredEligibleNonDupIds, requested, selectedIds);
    if (picked.length === 0) {
      setPickerNotice('Không còn câu hỏi chưa trùng nào khả dụng trong danh sách đang lọc.');
      return;
    }
    clearPendingImport();
    setSelectedIds(prev => {
      const next = new Set(prev);
      for (const id of picked) next.add(id);
      return next;
    });
    if (picked.length < Math.floor(requested)) {
      setPickerNotice(`Đã chọn thêm ${picked.length} câu (tối đa số câu khả dụng còn lại).`);
    } else {
      setPickerNotice(`Đã chọn ngẫu nhiên thêm ${picked.length} câu.`);
    }
  }

  async function handleImport() {
    if (submitting || selectedOrderedQuestions.length === 0 || selectedOrderedQuestions.length > MAX_IMPORT) return;
    const job = pendingImport.current ?? {
      requestId: crypto.randomUUID(),
      questionIds: selectedOrderedQuestions.map(q => q.id),
    };
    pendingImport.current = job;
    setSubmitting(true);
    setSubmitError('');
    try {
      const result = await apiFetch<{ version: number; added: number; ids: string[] }>(
        contentPath(topic.id) + '/questions/import-bank',
        {
          method: 'POST',
          body: JSON.stringify({
            requestId: job.requestId,
            version,
            questionIds: job.questionIds,
          }),
        }
      );
      if (!mounted.current) return;
      pendingImport.current = null;
      onImported(result.added ?? job.questionIds.length);
    } catch (error) {
      if (!mounted.current) return;
      setSubmitError(error instanceof Error ? error.message : 'Chưa thêm được câu hỏi từ ngân hàng đề.');
      if (!isUnknownError(error)) pendingImport.current = null;
    } finally {
      if (mounted.current) setSubmitting(false);
    }
  }

  function retryLoadSources() {
    const missing = selectedTopicIds.filter(id => !(id in questionsByTopicRef.current));
    if (missing.length === 0) return;
    const seq = ++fetchSeq.current;
    setLoadingTopics(true);
    setSourceError('');
    void apiFetch<{ questions: BankSourceQuestion[] }>('/api/teacher/question-bank/source-questions', {
      method: 'POST',
      body: JSON.stringify({ grade: topic.grade, topicIds: missing }),
    })
      .then(response => {
        if (!mounted.current || seq !== fetchSeq.current) return;
        const grouped: Record<string, BankSourceQuestion[]> = {};
        for (const id of missing) grouped[id] = [];
        for (const question of response.questions || []) {
          if (!grouped[question.topicId]) grouped[question.topicId] = [];
          grouped[question.topicId].push(question);
        }
        const merged = { ...questionsByTopicRef.current, ...grouped };
        questionsByTopicRef.current = merged;
        setQuestionsByTopic(merged);
      })
      .catch(error => {
        if (!mounted.current || seq !== fetchSeq.current) return;
        setSourceError(error instanceof Error ? error.message : 'Chưa tải được câu hỏi.');
      })
      .finally(() => {
        if (mounted.current && seq === fetchSeq.current) setLoadingTopics(false);
      });
  }

  const selectedCount = selectedOrderedQuestions.length;
  const overLimit = selectedCount > MAX_IMPORT;
  const selectedTopicSet = useMemo(() => new Set(selectedTopicIds), [selectedTopicIds]);

  return (
    <EditorDialog
      title={`Lấy câu hỏi từ ngân hàng đề · Khối ${topic.grade}`}
      busy={submitting}
      wide
      dialogClassName="bank-picker-dialog"
      onClose={onClose}
    >
      <div className="bank-picker-shell">
        <div className="bank-picker-body">
          <aside className="bank-picker-sources" aria-label="Nguồn câu hỏi">
            <div className="bank-picker-source-filters">
              <label>
                Phạm vi
                <select
                  aria-label="Lọc phạm vi nguồn"
                  value={scopeFilter}
                  onChange={e => setScopeFilter(e.target.value as '' | 'system' | 'school' | 'private')}
                >
                  <option value="">Tất cả</option>
                  <option value="system">Toàn hệ thống</option>
                  <option value="school">Trong trường</option>
                  <option value="private">Riêng</option>
                </select>
              </label>
              <label>
                Chương trình
                <select
                  aria-label="Lọc chương trình nguồn"
                  value={effectiveProgramFilter}
                  onChange={e => setProgramFilter(e.target.value)}
                >
                  <option value="">Tất cả</option>
                  {availablePrograms.map(program => (
                    <option key={program.id} value={program.id}>
                      {program.title}
                    </option>
                  ))}
                </select>
              </label>
              <label className="bank-picker-search-field">
                Tìm chủ đề / bộ đề
                <span>
                  <Search size={14} />
                  <input
                    aria-label="Tìm chủ đề hoặc bộ đề nguồn"
                    placeholder="Nhập tên chủ đề, bộ đề..."
                    value={sourceSearch}
                    onChange={e => setSourceSearch(e.target.value)}
                  />
                </span>
              </label>
            </div>

            {bankLoading && <p role="status" className="bank-picker-state">Đang tải danh sách chủ đề…</p>}
            {bankError && <p role="alert" className="form-error">{bankError}</p>}

            {!bankLoading && !bankError && (
              <div className="bank-picker-tree">
                {visibleSourceGroups.length === 0 ? (
                  <p className="bank-picker-state">Không có bộ đề phù hợp trong Khối {topic.grade}.</p>
                ) : (
                  visibleSourceGroups.map(group => {
                    const testIds = group.tests.map(t => t.id);
                    const checkedCount = testIds.filter(id => selectedTopicSet.has(id)).length;
                    const allChecked = checkedCount > 0 && checkedCount === testIds.length;
                    const partial = checkedCount > 0 && checkedCount < testIds.length;
                    const expanded = expandedSubjects.has(group.subjectId);
                    return (
                      <div key={group.subjectId} className="bank-picker-subject">
                        <div className="bank-picker-subject-row">
                          <button
                            type="button"
                            className="bank-picker-expand-btn"
                            aria-label={expanded ? `Thu gọn ${group.subject}` : `Mở rộng ${group.subject}`}
                            aria-expanded={expanded}
                            onClick={() =>
                              setExpandedSubjects(prev => {
                                const next = new Set(prev);
                                if (next.has(group.subjectId)) next.delete(group.subjectId);
                                else next.add(group.subjectId);
                                return next;
                              })
                            }
                          >
                            {expanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                          </button>
                          <label className="bank-picker-subject-label">
                            <SubjectCheckbox
                              checked={allChecked}
                              indeterminate={partial}
                              ariaLabel={`Chọn chủ đề ${group.subject}`}
                              onChange={checked => toggleSubjectTopics(group.tests, checked)}
                            />
                            <span className="bank-picker-subject-text">
                              <b>{group.subject}</b>
                              <small>{group.tests.length} bộ đề · {group.totalQuestions} câu</small>
                            </span>
                          </label>
                        </div>
                        {expanded && (
                          <ul className="bank-picker-tests">
                            {group.tests.map(test => (
                              <li key={test.id}>
                                <label>
                                  <input
                                    type="checkbox"
                                    aria-label={`Chọn bộ đề ${test.title}`}
                                    checked={selectedTopicSet.has(test.id)}
                                    onChange={e => toggleSingleTopic(test.id, e.target.checked)}
                                  />
                                  <span className="bank-picker-test-text">
                                    <span>{test.title}</span>
                                    <small>
                                      {SCOPE_LABELS[test.effectiveScope]} · {test.questions} câu
                                    </small>
                                  </span>
                                </label>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </aside>

          <div className="bank-picker-questions">
            <div className="bank-picker-toolbar">
              <div className="bank-picker-filter-row">
                <label className="bank-picker-qsearch">
                  <Search size={14} />
                  <input
                    aria-label="Tìm nội dung câu hỏi nguồn"
                    placeholder="Tìm nội dung câu hỏi…"
                    value={questionSearch}
                    onChange={e => setQuestionSearch(e.target.value)}
                  />
                </label>
                <select
                  aria-label="Lọc trạng thái câu hỏi"
                  value={viewMode}
                  onChange={e => setViewMode(e.target.value as 'all' | 'non_dup' | 'selected')}
                >
                  <option value="all">Tất cả ({loadedQuestions.length})</option>
                  <option value="non_dup">Chưa có trong bộ đề</option>
                  <option value="selected">Đang chọn ({selectedCount})</option>
                </select>
              </div>

              <div className="bank-picker-quick-row">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={filteredEligibleNonDupIds.length === 0}
                  onClick={() => {
                    clearPendingImport();
                    setPickerNotice('');
                    setSelectedIds(prev => selectAllEligible(prev, filteredSelectableMeta));
                  }}
                >
                  Chọn tất cả
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={selectedIds.size === 0}
                  onClick={() => {
                    clearPendingImport();
                    setPickerNotice('');
                    setSelectedIds(new Set());
                  }}
                >
                  Bỏ chọn tất cả
                </Button>
                <div className="bank-picker-random">
                  <input
                    type="number"
                    min={1}
                    max={MAX_IMPORT}
                    aria-label="Số câu chọn ngẫu nhiên"
                    value={randomCount}
                    onChange={e => setRandomCount(e.target.value)}
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={filteredEligibleNonDupIds.length === 0}
                    onClick={handleRandomPick}
                  >
                    <Shuffle size={14} />
                    Chọn ngẫu nhiên
                  </Button>
                </div>
              </div>

              {filteredTypeStats.length > 0 && (
                <div className="bank-picker-type-chips" role="group" aria-label="Chọn nhanh theo dạng câu hỏi">
                  {filteredTypeStats.map(stat => (
                    <div key={stat.qtype} className={'bank-picker-chip' + (stat.selectedCount > 0 ? ' is-active' : '')}>
                      <button
                        type="button"
                        className="bank-picker-chip-main"
                        aria-pressed={stat.allEligibleSelected}
                        onClick={() => {
                          clearPendingImport();
                          setPickerNotice('');
                          setSelectedIds(prev => toggleTypeSelection(prev, filteredSelectableMeta, stat.qtype));
                        }}
                      >
                        <span>{stat.label}</span>
                        <b>{stat.selectedCount}/{stat.eligible}</b>
                      </button>
                      {stat.selectedCount > 0 && (
                        <button
                          type="button"
                          className="bank-picker-chip-clear"
                          aria-label={`Bỏ tất cả câu ${stat.label}`}
                          title={`Bỏ tất cả câu ${stat.label}`}
                          onClick={() => {
                            clearPendingImport();
                            setPickerNotice('');
                            setSelectedIds(prev => deselectType(prev, loadedQuestions, stat.qtype));
                          }}
                        >
                          <X size={13} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {pickerNotice && <p role="status" className="bank-picker-notice">{pickerNotice}</p>}
            {sourceError && (
              <div className="bank-picker-error-box">
                <p role="alert" className="form-error">{sourceError}</p>
                <Button type="button" size="sm" variant="outline" onClick={retryLoadSources}>Thử tải lại</Button>
              </div>
            )}

            <div className="bank-picker-list-wrap">
              {selectedTopicIds.length === 0 ? (
                <p className="bank-picker-empty">Tick chọn một hoặc nhiều Chủ đề / Bộ đề ở cột bên trái để xem danh sách câu hỏi.</p>
              ) : loadingTopics ? (
                <p role="status" className="bank-picker-empty">Đang tải câu hỏi từ nguồn…</p>
              ) : filteredQuestions.length === 0 ? (
                <p className="bank-picker-empty">Không có câu hỏi nào khớp với bộ lọc hiện tại.</p>
              ) : (
                <ul className="bank-picker-list">
                  {filteredQuestions.map(q => {
                    const checked = selectedIds.has(q.id);
                    const hasImage = !!q.image || (Array.isArray(q.options) && q.options.some(o => !!o.image));
                    const answerOpen = expandedAnswers.has(q.id);
                    return (
                      <li
                        key={q.id}
                        className={'bank-picker-item' + (checked ? ' is-selected' : '') + (q.duplicate ? ' is-duplicate' : '')}
                      >
                        <input
                          type="checkbox"
                          className="bank-picker-item-check"
                          aria-label={`Chọn câu hỏi: ${q.body}`}
                          disabled={q.issue !== null}
                          checked={checked}
                          onChange={e => {
                            clearPendingImport();
                            setPickerNotice('');
                            setSelectedIds(prev => {
                              const next = new Set(prev);
                              if (e.target.checked) next.add(q.id);
                              else next.delete(q.id);
                              return next;
                            });
                          }}
                        />
                        <div className="bank-picker-item-body">
                          <div className="bank-picker-item-meta">
                            <span className="qf-question-badge">{QUESTION_TYPE_META[q.qtype]?.label || q.qtype}</span>
                            <span className="bank-picker-origin">{q.subject} · {q.topicTitle}</span>
                            <span className="bank-picker-scope-tag">{SCOPE_LABELS[q.effectiveScope]}</span>
                            <span>{formatPoints(q.points)} điểm</span>
                            {hasImage && (
                              <span className="bank-picker-img-tag" title="Câu hỏi có hình ảnh">
                                <ImageIcon size={13} /> Ảnh
                              </span>
                            )}
                            {q.duplicate && <span className="bank-picker-dup-badge">Đã có trong bộ đề</span>}
                          </div>
                          <p className="bank-picker-item-text">{q.body}</p>
                          {q.issue && <p className="question-legacy-notice">{q.issue}</p>}
                          {q.issue === null && (
                            <button
                              type="button"
                              className="bank-picker-answer-toggle"
                              onClick={() =>
                                setExpandedAnswers(prev => {
                                  const next = new Set(prev);
                                  if (next.has(q.id)) next.delete(q.id);
                                  else next.add(q.id);
                                  return next;
                                })
                              }
                            >
                              {answerOpen ? 'Ẩn đáp án' : 'Xem đáp án'}
                            </button>
                          )}
                          {answerOpen && q.issue === null && (
                            <div className="bank-picker-answer-preview">
                              {(q.qtype === 'mc' || q.qtype === 'cb') && (
                                <ul>
                                  {q.options.map((opt, idx) => {
                                    const ok = Array.isArray(q.answer) && q.answer.includes(idx);
                                    return (
                                      <li key={idx} className={ok ? 'is-correct' : undefined}>
                                        {ok ? '✓ ' : ''}{opt.text}
                                      </li>
                                    );
                                  })}
                                </ul>
                              )}
                              {(q.qtype === 'grid' || q.qtype === 'match') && q.rows && (
                                <ul>
                                  {q.rows.map((row, idx) => (
                                    <li key={idx}>
                                      {row.text} → <b>{row.correct}</b> ({formatPoints(row.points)}đ)
                                    </li>
                                  ))}
                                </ul>
                              )}
                              {q.qtype === 'hot' && <p>Câu bấm hình trên ảnh (giữ nguyên vùng đáp án đúng).</p>}
                            </div>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        </div>

        <footer className="bank-picker-footer">
          <div className="bank-picker-summary">
            <span className="bank-picker-summary-count">
              Đã chọn <b>{selectedCount}</b> câu hỏi
              {overLimit && <span className="form-error"> (tối đa {MAX_IMPORT} câu/lần)</span>}
            </span>
            {selectedTypeSummary.length > 0 && (
              <div className="bank-picker-summary-chips">
                {selectedTypeSummary.map(item => (
                  <span key={item.qtype} className="bank-picker-summary-chip">
                    {item.label}: <b>{item.count}</b>
                    <button
                      type="button"
                      aria-label={`Bỏ toàn bộ ${item.label} khỏi danh sách chọn`}
                      onClick={() => {
                        clearPendingImport();
                        setSelectedIds(prev => deselectType(prev, loadedQuestions, item.qtype));
                      }}
                    >
                      <X size={12} />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
          {submitError && <p role="alert" className="form-error bank-picker-submit-error">{submitError}</p>}
          <div className="bank-picker-footer-actions">
            <Button type="button" variant="outline" disabled={submitting} onClick={onClose}>
              Hủy
            </Button>
            <Button
              type="button"
              disabled={submitting || selectedCount === 0 || overLimit}
              onClick={() => void handleImport()}
            >
              {submitting ? 'Đang thêm…' : `Thêm ${selectedCount} câu vào bộ đề`}
            </Button>
          </div>
        </footer>
      </div>
    </EditorDialog>
  );
}

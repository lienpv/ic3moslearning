import { useEffect, useState } from 'react';
import { NavLink } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, RefreshCw } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { Button } from './ui/button';

export interface TeacherHealthIssue {
  code: string;
  severity: 'error' | 'warning';
  topicId?: string;
  message: string;
  remediation: string;
}

export interface TeacherHealthSummary {
  classes: number;
  students: number;
  topics: number;
  readyTopics: number;
  notReadyTopics: number;
  questions: number;
  submissions: number;
  cancelledSubmissions: number;
}

export interface TeacherHealthReport {
  checkedAt: string;
  day: string;
  summary: TeacherHealthSummary;
  issues: TeacherHealthIssue[];
}

export default function TeacherHealthBanner() {
  const [report, setReport] = useState<TeacherHealthReport | null>(null);
  const [loading, setLoading] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const value = await apiFetch<TeacherHealthReport>('/api/teacher/health');
      if (value && value.summary && Array.isArray(value.issues)) {
        setReport(value);
      }
    } catch {
      // Non-blocking banner: do not disrupt dashboard if health endpoint is unavailable.
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  if (!report) return null;
  const { summary, issues } = report;

  return (
    <section className="dashboard-panel teacher-health-panel" aria-label="Sức khỏe dữ liệu">
      <div className="results-panel-head">
        <div>
          <p>ĐỐI CHIẾU & SỨC KHỎE DỮ LIỆU</p>
          <h2>
            {issues.length === 0 ? (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, color: '#15803d' }}>
                <CheckCircle2 size={20} aria-hidden="true" />
                Dữ liệu ổn định
              </span>
            ) : (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, color: '#b91c1c' }}>
                <AlertTriangle size={20} aria-hidden="true" />
                {issues.length} cảnh báo cần kiểm tra
              </span>
            )}
          </h2>
        </div>
        <Button size="sm" variant="outline" disabled={loading} onClick={() => void load()}>
          <RefreshCw size={15} className={loading ? 'spinning' : ''} />
          Kiểm tra lại
        </Button>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px 18px', fontSize: 14, color: '#334155', marginBottom: issues.length ? 12 : 0 }}>
        <span><b>{summary.classes}</b> lớp</span>
        <span><b>{summary.students}</b> học sinh</span>
        <span><b>{summary.readyTopics}/{summary.topics}</b> bộ đề sẵn sàng</span>
        <span><b>{summary.questions}</b> câu hỏi</span>
        <span><b>{summary.submissions}</b> bài nộp hợp lệ</span>
        {summary.cancelledSubmissions > 0 && <span style={{ color: '#64748b' }}><b>{summary.cancelledSubmissions}</b> bài bị hủy</span>}
      </div>

      {issues.length > 0 && (
        <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: 8 }}>
          {issues.map((issue, index) => (
            <li
              key={issue.code + '/' + (issue.topicId || index)}
              role="alert"
              style={{
                padding: '10px 12px',
                borderRadius: 8,
                border: `1px solid ${issue.severity === 'error' ? '#fecaca' : '#fde68a'}`,
                background: issue.severity === 'error' ? '#fef2f2' : '#fffbeb',
                color: issue.severity === 'error' ? '#991b1b' : '#92400e',
                fontSize: 14,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 12,
                flexWrap: 'wrap'
              }}
            >
              <div>
                <b>{issue.message}</b>
                <div style={{ fontSize: 13, marginTop: 3 }}>{issue.remediation}</div>
              </div>
              {issue.topicId && (
                <NavLink className="topic-edit-link" to={'/giao-vien/bo-de/' + encodeURIComponent(issue.topicId)}>
                  Mở bộ đề
                </NavLink>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

import './student-quiz.css';

export interface QuizLoadingProps {
  message?: string;
  embedded?: boolean;
}

export default function QuizLoading({ message = 'Đang tải dữ liệu...', embedded = false }: QuizLoadingProps) {
  const ariaLabel = message.replace(/(\.\.\.|…)+$/g, '').trim() || 'Đang tải dữ liệu';
  const content = (
    <>
      <p>{message}</p>
      <div className="study-loading-progress" role="progressbar" aria-label={ariaLabel}>
        <div />
      </div>
    </>
  );

  if (embedded) {
    return (
      <div className="study-loading study-loading-embedded" role="status">
        {content}
      </div>
    );
  }

  return (
    <div className="study-loading-screen">
      <header className="reference-hero"><b>Bộ câu hỏi ôn luyện IC3/MOS</b></header>
      <section className="reference-card study-loading" role="status">
        {content}
      </section>
    </div>
  );
}

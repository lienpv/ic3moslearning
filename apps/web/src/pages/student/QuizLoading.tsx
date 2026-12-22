import './student-quiz.css';

export default function QuizLoading() {
 return <div className="study-loading-screen">
  <header className="reference-hero"><b>Bộ câu hỏi ôn luyện IC3/MOS</b></header>
  <section className="reference-card study-loading" role="status">
   <p>Đang tải dữ liệu...</p>
   <div className="study-loading-progress" role="progressbar" aria-label="Đang tải dữ liệu">
    <div/>
   </div>
  </section>
 </div>;
}

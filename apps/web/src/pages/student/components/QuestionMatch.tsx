import { useState, type DragEvent } from 'react';
import { X } from 'lucide-react';

interface MatchRow { i: number; text: string }
interface MatchChoice { i: number; text: string; image: string | null }

export default function QuestionMatch({
  rows,
  choices,
  selected,
  disabled = false,
  onChange,
}: {
  rows: readonly MatchRow[];
  choices: readonly MatchChoice[];
  selected: readonly number[];
  disabled?: boolean;
  onChange: (next: number[]) => void;
}) {
  const [pickedChoice, setPickedChoice] = useState<number | null>(null);
  const [draggingChoice, setDraggingChoice] = useState<number | null>(null);
  const [hoverRow, setHoverRow] = useState<number | null>(null);
  const [hoverPool, setHoverPool] = useState(false);

  const assigned = rows.map(row => {
    const val = selected[row.i];
    return typeof val === 'number' && Number.isInteger(val) && val >= 0 ? val : -1;
  });

  const usedSet = new Set(assigned.filter(val => val >= 0));
  const pool = choices.filter(choice => !usedSet.has(choice.i));

  function assignChoiceToRow(rowIndex: number, choiceIndex: number) {
    if (disabled) return;
    const next = [...assigned];
    const previousRow = next.indexOf(choiceIndex);
    const displaced = next[rowIndex];
    next[rowIndex] = choiceIndex;
    if (previousRow !== -1 && previousRow !== rowIndex) {
      next[previousRow] = displaced >= 0 ? displaced : -1;
    }
    setPickedChoice(null);
    setDraggingChoice(null);
    setHoverRow(null);
    onChange(next);
  }

  function unassignRow(rowIndex: number) {
    if (disabled) return;
    const next = [...assigned];
    next[rowIndex] = -1;
    setPickedChoice(null);
    setDraggingChoice(null);
    onChange(next);
  }

  function handleDragStart(event: DragEvent<HTMLElement>, choiceIndex: number) {
    if (disabled) {
      event.preventDefault();
      return;
    }
    setDraggingChoice(choiceIndex);
    setPickedChoice(null);
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', String(choiceIndex));
  }

  function readDraggedChoice(event: DragEvent<HTMLElement>): number | null {
    if (draggingChoice !== null) return draggingChoice;
    const raw = event.dataTransfer.getData('text/plain');
    if (raw === '') return null;
    const parsed = Number(raw);
    return Number.isInteger(parsed) && parsed >= 0 ? parsed : null;
  }

  function handleRowDrop(event: DragEvent<HTMLElement>, rowIndex: number) {
    event.preventDefault();
    const choiceIndex = readDraggedChoice(event);
    setHoverRow(null);
    if (choiceIndex === null) return;
    assignChoiceToRow(rowIndex, choiceIndex);
  }

  function handlePoolDrop(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    const choiceIndex = readDraggedChoice(event);
    setHoverPool(false);
    setDraggingChoice(null);
    if (choiceIndex === null || disabled) return;
    const rowIdx = assigned.indexOf(choiceIndex);
    if (rowIdx !== -1) unassignRow(rowIdx);
  }

  return (
    <div className="match-board" role="group" aria-label="Bài ghép nối">
      <p className="match-hint">
        Kéo mảnh ghép ở cột phải thả vào ô bên trái, hoặc bấm chọn mảnh ghép rồi bấm vào mục tương ứng.
      </p>
      <div className="match-columns">
        <div className="match-rows" aria-label="Các mục cần ghép">
          {rows.map(row => {
            const matchedIndex = assigned[row.i];
            const matchedChoice =
              matchedIndex >= 0 ? choices.find(c => c.i === matchedIndex) : undefined;
            const isTargetActive = !disabled && (hoverRow === row.i || pickedChoice !== null);
            return (
              <div
                key={row.i}
                className={
                  'match-pair-row' +
                  (matchedChoice ? ' is-paired' : '') +
                  (isTargetActive ? ' is-drop-ready' : '') +
                  (hoverRow === row.i ? ' is-hover' : '')
                }
                onDragOver={event => {
                  if (disabled) return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = 'move';
                  setHoverRow(row.i);
                }}
                onDragLeave={() => {
                  if (hoverRow === row.i) setHoverRow(null);
                }}
                onDrop={event => handleRowDrop(event, row.i)}
                onClick={() => {
                  if (disabled || pickedChoice === null) return;
                  assignChoiceToRow(row.i, pickedChoice);
                }}
              >
                <div className="match-piece is-left" data-row={row.i}>
                  <span>{row.text}</span>
                </div>
                {matchedChoice ? (
                  <div
                    className="match-piece is-right is-locked"
                    draggable={!disabled}
                    onDragStart={event => handleDragStart(event, matchedChoice.i)}
                    onDragEnd={() => {
                      setDraggingChoice(null);
                      setHoverRow(null);
                    }}
                  >
                    <span>{matchedChoice.text}</span>
                    {!disabled && (
                      <button
                        type="button"
                        className="match-unpair-btn"
                        aria-label={`Bỏ ghép ${row.text}`}
                        title="Bỏ ghép"
                        onClick={event => {
                          event.stopPropagation();
                          unassignRow(row.i);
                        }}
                      >
                        <X size={14} />
                      </button>
                    )}
                  </div>
                ) : (
                  <button
                    type="button"
                    className="match-slot"
                    disabled={disabled}
                    aria-label={`Ghép vào ${row.text}`}
                    onClick={event => {
                      event.stopPropagation();
                      if (pickedChoice !== null) assignChoiceToRow(row.i, pickedChoice);
                    }}
                  >
                    {pickedChoice !== null ? 'Bấm để ghép vào đây' : 'Thả mảnh ghép vào đây'}
                  </button>
                )}
              </div>
            );
          })}
        </div>

        <div
          className={'match-pool' + (hoverPool ? ' is-hover' : '')}
          aria-label="Các mảnh ghép"
          onDragOver={event => {
            if (disabled) return;
            event.preventDefault();
            setHoverPool(true);
          }}
          onDragLeave={() => setHoverPool(false)}
          onDrop={handlePoolDrop}
        >
          <div className="match-pool-title">Mảnh ghép ({pool.length})</div>
          {pool.length > 0 ? (
            <div className="match-pool-items">
              {pool.map(choice => {
                const isPicked = pickedChoice === choice.i;
                return (
                  <button
                    key={choice.i}
                    type="button"
                    className={'match-piece is-right is-pool' + (isPicked ? ' is-picked' : '')}
                    disabled={disabled}
                    draggable={!disabled}
                    aria-pressed={isPicked}
                    onDragStart={event => handleDragStart(event, choice.i)}
                    onDragEnd={() => {
                      setDraggingChoice(null);
                      setHoverRow(null);
                      setHoverPool(false);
                    }}
                    onClick={() => setPickedChoice(current => (current === choice.i ? null : choice.i))}
                  >
                    <span>{choice.text}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="match-pool-empty">Đã ghép hết các mảnh ghép.</p>
          )}
        </div>
      </div>
    </div>
  );
}

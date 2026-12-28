function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatInline(escaped: string): string {
  return escaped.replace(/\*\*([^*]+?)\*\*/g, '<b>$1</b>');
}

export function formatAiText(text: string): string {
  if (!text || typeof text !== 'string') return '';
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const out: string[] = [];
  let inList = false;

  const closeList = () => {
    if (inList) {
      out.push('</ul>');
      inList = false;
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      closeList();
      continue;
    }
    const bullet = line.match(/^[-*]\s+(.*)$/);
    if (bullet) {
      if (!inList) {
        out.push('<ul>');
        inList = true;
      }
      out.push(`<li>${formatInline(escapeHtml(bullet[1]))}</li>`);
    } else {
      closeList();
      out.push(`<p>${formatInline(escapeHtml(line))}</p>`);
    }
  }
  closeList();
  return out.join('');
}

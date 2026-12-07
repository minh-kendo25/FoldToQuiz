export function parseAnswerSymbols(value: string, count = 8): number[] | null {
  const raw = value
    .normalize('NFKC')
    .trim()
    .replace(/^[([{]\s*|\s*[)\]}]$/g, '');
  const delimited = /^[A-Ha-h1-8](?:\s*(?:[,;+/&]|and|và)\s*[A-Ha-h1-8])+$/iu.test(raw);
  if (!delimited && !/^(?:[A-H1-8]{1,8}|[a-h])$/.test(raw)) return null;
  const symbols = raw
    .replace(/and|và/giu, ',')
    .split(/[\s,;+/&]+/)
    .join('')
    .toUpperCase();
  const values = [
    ...new Set([...symbols].map((c) => (/[1-8]/.test(c) ? Number(c) - 1 : c.charCodeAt(0) - 65))),
  ].sort((a, b) => a - b);
  return values.length && values.every((n) => n >= 0 && n < count) ? values : null;
}
export function expectedAnswers(text: string): number | undefined {
  const match = text.match(
    /(?:choose|select|chọn)\s+(?:the\s+)?(0?[2-8]|two|three|four|five|six|seven|eight|hai|ba|bốn|năm)\b/iu,
  );
  if (!match) return undefined;
  const words: Record<string, number> = {
    two: 2,
    three: 3,
    four: 4,
    five: 5,
    six: 6,
    seven: 7,
    eight: 8,
    hai: 2,
    ba: 3,
    bốn: 4,
    năm: 5,
  };
  return words[match[1].toLowerCase()] ?? Number(match[1]);
}

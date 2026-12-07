import type { TextContent, PDFOperatorList } from 'pdfjs-dist/types/src/display/api.js';

type Matrix = number[];
export const multiply = (a: Matrix, b: Matrix): Matrix => [
  a[0] * b[0] + a[2] * b[1],
  a[1] * b[0] + a[3] * b[1],
  a[0] * b[2] + a[2] * b[3],
  a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4],
  a[1] * b[4] + a[3] * b[5] + a[5],
];

// Recover short horizontal underlines for fixed-width Japanese text. PDF.js merges
// adjacent font runs, so font weight alone cannot identify the vocabulary target.
// Other layouts remain plain text; never use color/formatting to guess an answer.
export function pdfText(
  content: TextContent,
  operators: PDFOperatorList,
  ops: Record<string, number>,
) {
  let matrix: Matrix = [1, 0, 0, 1, 0, 0];
  const stack: Matrix[] = [];
  const lines: { left: number; right: number; y: number }[] = [];
  operators.fnArray.forEach((op, i) => {
    const args = operators.argsArray[i];
    if (op === ops.save) stack.push([...matrix]);
    else if (op === ops.restore) matrix = stack.pop() ?? [1, 0, 0, 1, 0, 0];
    else if (op === ops.transform) matrix = multiply(matrix, args);
    else if (
      op === ops.constructPath &&
      args?.[2] &&
      Math.abs(matrix[1]) < 0.001 &&
      Math.abs(matrix[2]) < 0.001
    ) {
      const [x1, y1, x2, y2] = args[2];
      // Ignore complex paths, dashed rules, and filled backgrounds.
      const simple = args[1]?.length === 1 && args[1][0]?.length <= 16;
      const height = Math.abs((y2 - y1) * matrix[3]);
      const width = Math.abs((x2 - x1) * matrix[0]);
      if (simple && height <= 2 && width >= 3 && width < 160) {
        const a = matrix[0] * x1 + matrix[4],
          b = matrix[0] * x2 + matrix[4];
        lines.push({
          left: Math.min(a, b),
          right: Math.max(a, b),
          y: (matrix[3] * (y1 + y2)) / 2 + matrix[5],
        });
      }
    }
  });
  let emphasized = 0;
  const segments: { text: string; x: number; y: number; width: number; height: number }[] = [];
  const text = content.items
    .map((item) => {
      if (!('str' in item)) return '';
      let str = item.str;
      if (
        item.dir === 'ltr' &&
        item.height > 0 &&
        Math.abs(item.transform[1]) < 0.001 &&
        /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Punctuation}\sー]+$/u.test(str)
      ) {
        const chars = [...str];
        const weights = chars.map((c) => (/\s/u.test(c) ? 0.25 : 1));
        const scale = item.width / weights.reduce((a, b) => a + b, 0);
        if (Math.abs(scale - item.height) < item.height * 0.08) {
          let x = item.transform[4];
          const spans = chars.map((_, i) => {
            const left = x;
            x += weights[i] * scale;
            return { left, right: x };
          });
          const ranges = lines.filter(
            (l) =>
              l.y < item.transform[5] &&
              l.y > item.transform[5] - item.height * 0.4 &&
              l.left >= item.transform[4] - 1 &&
              l.right <= item.transform[4] + item.width + 1,
          );
          const selected = spans.map((s) =>
            ranges.some(
              (l) => (s.left + s.right) / 2 >= l.left && (s.left + s.right) / 2 <= l.right,
            ),
          );
          if (selected.some(Boolean)) {
            str = chars
              .map(
                (c, i) =>
                  `${selected[i] && !selected[i - 1] ? '【' : ''}${c}${selected[i] && !selected[i + 1] ? '】' : ''}`,
              )
              .join('');
            emphasized++;
          }
        }
      }
      segments.push({
        text: str,
        x: item.transform[4],
        y: item.transform[5],
        width: item.width,
        height: item.height,
      });
      return str + (item.hasEOL ? '\n' : ' ');
    })
    .join('')
    .trim();
  return { text, emphasized, segments };
}

export function hasSubstantialImage(
  operators: PDFOperatorList,
  ops: Record<string, number>,
  pageArea: number,
) {
  let matrix = [1, 0, 0, 1, 0, 0];
  const stack: number[][] = [];
  let largest = 0;
  operators.fnArray.forEach((op, i) => {
    const args = operators.argsArray[i];
    if (op === ops.save || op === ops.paintFormXObjectBegin) {
      stack.push([...matrix]);
      if (op === ops.paintFormXObjectBegin && args?.[0]) matrix = multiply(matrix, args[0]);
    } else if (op === ops.restore || op === ops.paintFormXObjectEnd)
      matrix = stack.pop() ?? [1, 0, 0, 1, 0, 0];
    else if (op === ops.transform) matrix = multiply(matrix, args);
    else if (op === ops.paintImageXObject || op === ops.paintInlineImageXObject)
      largest = Math.max(largest, Math.abs(matrix[0] * matrix[3] - matrix[1] * matrix[2]));
  });
  return largest >= pageArea * 0.03;
}

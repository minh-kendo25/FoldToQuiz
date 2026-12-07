export type LayoutLine = {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  confidence?: number;
};
export function layoutText(lines: LayoutLine[]) {
  return lines
    .map(
      (line, i) =>
        (i
          ? Math.abs(line.y - lines[i - 1].y) < Math.min(line.height, lines[i - 1].height) * 0.45
            ? ' '
            : '\n'
          : '') + line.text,
    )
    .join('');
}
const question =
  /^(?:(?:câu(?:\s+hỏi)?|question|q[.:]?|問(?!題))\s*\d+\s*[.:)\-]?\s*[^\d\s.:)\-]|\d+[.)]\s+.+[?？])/iu;

// Infer columns from question anchors, not from A/B/C/D choices arranged in a row.
// Wide headings/answer tables form separate horizontal bands and retain their place.
export function readingOrder<T extends LayoutLine>(blocks: T[]): T[] {
  if (!blocks.length) return [];
  const byRow = (a: T, b: T) =>
    Math.abs(a.y - b.y) <= Math.min(a.height, b.height) * 0.35 ? a.x - b.x : a.y - b.y;
  const anchors = blocks.filter((b) => question.test(b.text.trim())).sort((a, b) => a.x - b.x);
  const left = Math.min(...blocks.map((b) => b.x));
  const right = Math.max(...blocks.map((b) => b.x + b.width));
  const width = right - left;
  const cuts: number[] = [];
  for (let i = 1; i < anchors.length; i++)
    if (anchors[i].x - anchors[i - 1].x > width * 0.24)
      cuts.push((anchors[i - 1].x + anchors[i].x) / 2);
  if (!cuts.length || cuts.length > 3) return [...blocks].sort(byRow);
  // Anchor x positions mark column starts. A cut must fall before the right
  // anchor but beyond the left column's actual content wherever possible.
  const boundaries = cuts.map((cut) => {
    const next = anchors.find((a) => a.x > cut)!;
    const leftEdges = blocks
      .filter((b) => b.x < cut && b.x + b.width <= next.x)
      .map((b) => b.x + b.width);
    return (Math.max(cut, ...leftEdges) + next.x) / 2;
  });
  const spanning = blocks.filter((b) =>
    boundaries.some((cut) => b.x < cut && b.x + b.width > cut + width * 0.05),
  );
  const spans = new Set(spanning);
  const pending = blocks.filter((b) => !spans.has(b));
  const ordered: T[] = [];
  const appendBand = (before: number) => {
    const band = pending.filter((b) => b.y < before);
    for (let col = 0; col <= boundaries.length; col++)
      ordered.push(
        ...band.filter((b) => boundaries.filter((x) => b.x > x).length === col).sort(byRow),
      );
    for (const b of band) pending.splice(pending.indexOf(b), 1);
  };
  for (const wide of spanning.sort(byRow)) {
    appendBand(wide.y - wide.height * 0.4);
    ordered.push(wide);
  }
  appendBand(Infinity);
  return ordered;
}

export function mergeTextRows(items: LayoutLine[]): LayoutLine[] {
  const rows: LayoutLine[] = [];
  for (const item of [...items].sort((a, b) => a.y - b.y || a.x - b.x)) {
    if (!item.text.trim()) continue;
    const row = [...rows]
      .reverse()
      .find(
        (r) =>
          Math.abs(r.y - item.y) < Math.min(r.height, item.height) * 0.45 &&
          item.x >= r.x &&
          item.x - r.x - r.width < Math.max(r.height, item.height) * 2.5,
      );
    if (row) {
      row.text += ' ' + item.text;
      row.width = Math.max(row.x + row.width, item.x + item.width) - row.x;
      row.height = Math.max(row.height, item.height);
    } else rows.push({ ...item });
  }
  return rows;
}

export function overlayNative(ocr: LayoutLine[], native: LayoutLine[]) {
  const lines = ocr.map((l) => ({ ...l }));
  for (const original of native) {
    const match = lines.findIndex((line) => {
      const overlapX = Math.max(
        0,
        Math.min(line.x + line.width, original.x + original.width) - Math.max(line.x, original.x),
      );
      const overlapY = Math.max(
        0,
        Math.min(line.y + line.height, original.y + original.height) - Math.max(line.y, original.y),
      );
      return (
        overlapX >= line.width * 0.65 && overlapY >= Math.min(line.height, original.height) * 0.45
      );
    });
    if (match >= 0) lines[match] = original;
    else if (
      !lines.some(
        (line) =>
          line.text.replace(/\s/g, '') === original.text.replace(/\s/g, '') &&
          Math.abs(line.y - original.y) < original.height,
      )
    )
      lines.push(original);
  }
  return readingOrder(lines);
}

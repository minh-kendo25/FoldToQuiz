import { t } from './i18n.js';
import type { DocumentData, SourceUnit } from './model.js';
export function splitSources(units: SourceUnit[], limit = 48000): SourceUnit[][] {
  const pieces: SourceUnit[] = [];
  for (const original of units) {
    const unit = original.text
      ? original
      : { ...original, text: original.frame ? t('[Khung ảnh cần đọc]') : '' };
    for (let at = 0; at < unit.text.length;) {
      let end = Math.min(at + limit, unit.text.length);
      if (end < unit.text.length) {
        const boundary = unit.text.lastIndexOf('\n', end);
        if (boundary > at + limit / 2) end = boundary;
      }
      pieces.push({ label: unit.label, text: unit.text.slice(at, end), frame: unit.frame });
      at = end;
    }
  }
  const chunks: SourceUnit[][] = [];
  let chunk: SourceUnit[] = [];
  let size = 0;
  for (const p of pieces) {
    const images = new Set([...chunk, p].flatMap((u) => u.frame?.assetIds ?? []));
    if ((size + p.text.length > limit || images.size > 12) && chunk.length) {
      chunks.push(chunk);
      chunk = [];
      size = 0;
    }
    chunk.push(p);
    size += p.text.length;
  }
  if (chunk.length) chunks.push(chunk);
  return chunks;
}
export function allocateChunks(all: SourceUnit[][], count: number) {
  // Repack across page/slide boundaries; a page is never a request boundary.
  all = splitSources(all.flat());
  // Visit evenly spaced portions when a small quiz cannot cover every chunk.
  const batches = Math.min(all.length, count);
  const chunks = Array.from(
    { length: batches },
    (_, i) => all[Math.floor((i * all.length) / batches)],
  );
  const counts = chunks.map((_, i) => Math.floor(count / batches) + (i < count % batches ? 1 : 0));
  const requests: SourceUnit[][] = [];
  const sizes: number[] = [];
  chunks.forEach((chunk, i) => {
    let left = counts[i];
    while (left > 0) {
      requests.push(chunk);
      sizes.push(Math.min(20, left));
      left -= Math.min(20, left);
    }
  });
  return { chunks: requests, counts: sizes };
}

export function aiSources(document: DocumentData, mode: 'generate' | 'extract'): SourceUnit[] {
  return document.units.map((u) => ({
    label: u.label,
    text: [u.text, u.frame?.caption].filter(Boolean).join('\n'),
    frame: mode === 'extract' || !u.text.trim() || (u.confidence ?? 100) < 65 ? u.frame : undefined,
  }));
}

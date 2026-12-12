import { t } from '../shared/i18n.js';
import { createCanvas, ImageData, type Canvas } from '@napi-rs/canvas';
import type { PDFPageProxy, PDFOperatorList } from 'pdfjs-dist/types/src/display/api.js';
import { multiply, pdfText } from './pdf-text.js';
import {
  mergeTextRows,
  readingOrder,
  layoutText,
  overlayNative,
  type LayoutLine,
} from './layout.js';
import type { SourceUnit } from '../shared/model.js';
import type { ReadOptions } from './ocr.js';
import { AssetCollector } from './media.js';

type OCR = (
  image: Buffer,
  label: string,
) => Promise<{ text: string; confidence: number; lines?: LayoutLine[] }>;
type Picture = {
  canvas: Canvas;
  x: number;
  y: number;
  width: number;
  height: number;
  page: number;
  pageHeight: number;
  rotated: boolean;
  native: LayoutLine[];
};
type Pending = {
  canvas: Canvas;
  label: string;
  first: number;
  last: number;
  atEnd: boolean;
  caption: string[];
  captionLabels: string[];
  captionIds: string[];
  joined: boolean;
  warnings: string[];
  native: LayoutLine[];
};
const optionLine = /^\s*(?:\(?[A-Ha-h1-8][.):：]|[①②③④⑤⑥⑦⑧])/u;

function pixels(image: any): Canvas | null {
  if (
    !image ||
    !image.width ||
    !image.height ||
    image.width * image.height > 20_000_000 ||
    !image.data
  )
    return null;
  const { width, height, kind, data } = image;
  let rgba: Uint8ClampedArray;
  if (kind === 3) rgba = new Uint8ClampedArray(data.buffer, data.byteOffset, data.byteLength);
  else {
    rgba = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const at = (y * width + x) * 4;
        if (kind === 2) {
          const i = (y * width + x) * 3;
          rgba[at] = data[i];
          rgba[at + 1] = data[i + 1];
          rgba[at + 2] = data[i + 2];
        } else if (kind === 1) {
          const v = (data[y * Math.ceil(width / 8) + (x >> 3)] >> (7 - (x & 7))) & 1 ? 255 : 0;
          rgba[at] = rgba[at + 1] = rgba[at + 2] = v;
        } else return null;
        rgba[at + 3] = 255;
      }
  }
  const canvas = createCanvas(width, height);
  canvas.getContext('2d').putImageData(new ImageData(rgba, width, height), 0, 0);
  return canvas;
}

// Only remove overlap that contains matching ink. Plain white margins are not
// evidence that two different fragments overlap.
export function overlapRows(previous: Canvas, next: Canvas): number {
  if (previous.width !== next.width) return 0;
  const max = Math.min(previous.height, next.height, 1200),
    width = previous.width;
  if (max < 4) return 0;
  const a = previous.getContext('2d').getImageData(0, previous.height - max, width, max).data;
  const b = next.getContext('2d').getImageData(0, 0, width, max).data;
  const signature = (data: Uint8ClampedArray, row: number) => {
    let hash = 2166136261,
      ink = 0;
    for (let x = 2; x < width; x += Math.max(1, Math.floor(width / 80))) {
      const i = (row * width + x) * 4,
        v = Math.round((data[i] + data[i + 1] + data[i + 2]) / 12);
      hash = Math.imul(hash ^ (v >>> 0), 16777619);
      if (v < 59) ink++;
    }
    return { hash, ink };
  };
  const rowsA = Array.from({ length: max }, (_, i) => signature(a, i)),
    rowsB = Array.from({ length: max }, (_, i) => signature(b, i));
  for (let rows = max; rows >= 4; rows--) {
    if (!rowsA.slice(max - rows).every((r, i) => r.hash === rowsB[i].hash)) continue;
    let ink = 0,
      error = 0,
      samples = 0;
    for (let y = 0; y < rows; y += 2)
      for (let x = 0; x < width; x += 4) {
        const i = ((max - rows + y) * width + x) * 4,
          j = (y * width + x) * 4;
        if (a[i] + a[i + 1] + a[i + 2] < 720 || b[j] + b[j + 1] + b[j + 2] < 720) {
          ink++;
          error +=
            Math.abs(a[i] - b[j]) + Math.abs(a[i + 1] - b[j + 1]) + Math.abs(a[i + 2] - b[j + 2]);
        }
        samples++;
      }
    if (ink > Math.max(8, samples * 0.003) && error / ink < 1.5) return rows;
  }
  return 0;
}

export class PdfFrames {
  readonly units: SourceUnit[] = [];
  private pageEmphasis = new Map<number, import('../shared/model.js').Emphasis[]>();
  private pending: Pending | null = null;
  private count = 0;
  constructor(
    private recognize: OCR,
    private assets: AssetCollector,
    private options: ReadOptions,
    private warnings: string[],
  ) {}
  private async flush() {
    const pending = this.pending;
    if (!pending) return;
    this.pending = null;
    this.options.signal?.throwIfAborted();
    const label =
      pending.first === pending.last
        ? t('Trang {0} · khung {1}', pending.first, ++this.count)
        : t('Trang {0}–{1} · khung {2}', pending.first, pending.last, ++this.count);
    const id = await this.assets.capture(pending.canvas, label, 'question');
    const scale = Math.min(
      2,
      Math.sqrt(4_000_000 / (pending.canvas.width * pending.canvas.height)),
    );
    const input = createCanvas(
      Math.max(3, Math.round(pending.canvas.width * scale)),
      Math.max(3, Math.round(pending.canvas.height * scale)),
    );
    input.getContext('2d').drawImage(pending.canvas, 0, 0, input.width, input.height);
    const rasterMarks: import('../shared/model.js').Emphasis[] = [];
    let text = '',
      confidence = 0;
    if (pending.canvas.height >= 14 && pending.canvas.width >= 20) {
      const recognized = await this.recognize(input.toBuffer('image/png'), label);
      const lines = recognized.lines?.filter((l) => {
        if (l.x > input.width * 0.5 && l.y > input.height * 0.8 && !optionLine.test(l.text))
          return false;
        if (l.y < input.height * 0.05 || l.y > input.height * 0.86) {
          const letters = [...l.text].filter((c) => /\p{L}/u.test(c)).length;
          if (letters < l.text.length * 0.4 || /[^\s]{45,}/u.test(l.text)) return false;
        }
        return true;
      });
      for (const line of lines ?? []) {
        const x = Math.max(0, Math.floor(line.x)),
          y = Math.max(0, Math.floor(line.y)),
          w = Math.min(input.width - x, Math.ceil(line.width)),
          h = Math.min(input.height - y, Math.ceil(line.height));
        if (w <= 0 || h <= 0) continue;
        const data = input.getContext('2d').getImageData(x, y, w, h).data;
        let ink = 0,
          red = 0;
        for (let i = 0; i < data.length; i += 8) {
          const r = data[i],
            g = data[i + 1],
            b = data[i + 2];
          if (Math.min(r, g, b) < 180) {
            ink++;
            if (r > 120 && r > g * 1.5 && r > b * 1.5) red++;
          }
        }
        if (red > 8 && red > ink * 0.45) rasterMarks.push({ text: line.text, kind: 'red' });
      }
      const merged = overlayNative(
        lines ?? [],
        pending.native.map((l) => ({
          ...l,
          x: l.x * scale,
          y: l.y * scale,
          width: l.width * scale,
          height: l.height * scale,
        })),
      );
      text = merged.length ? layoutText(readingOrder(merged)) : recognized.text;
      confidence =
        pending.native.reduce((n, l) => n + l.text.length, 0) >= text.length * 0.8
          ? 100
          : recognized.confidence;
    }
    this.units.push({
      label: label + ' · OCR',
      text,
      confidence,
      emphasis: rasterMarks,
      frame: {
        id: `frame-${this.count}`,
        label,
        assetIds: [...(id ? [id] : []), ...pending.captionIds].slice(0, 12),
        caption: pending.caption.join('\n'),
        captionLabel: [...new Set(pending.captionLabels)].join(' / ').slice(0, 200),
        joined: pending.joined,
        warnings: pending.warnings,
      },
    });
  }
  private async picture(picture: Picture) {
    const old = this.pending;
    const consecutive =
      old && !old.caption.length && old.atEnd && picture.y < 3 && picture.page === old.last + 1;
    const sameWidth =
      old &&
      Math.abs(old.canvas.width - picture.canvas.width) < Math.max(3, old.canvas.width * 0.02);
    const partial =
      old &&
      (old.canvas.height < old.canvas.width * 0.49 ||
        picture.canvas.height < picture.canvas.width * 0.49);
    if (
      consecutive &&
      sameWidth &&
      partial &&
      old.canvas.height + picture.canvas.height <= old.canvas.width * 1.6
    ) {
      const overlap = overlapRows(old.canvas, picture.canvas),
        height = old.canvas.height + picture.canvas.height - overlap;
      const joined = createCanvas(old.canvas.width, height),
        ctx = joined.getContext('2d');
      ctx.fillStyle = 'white';
      ctx.fillRect(0, 0, joined.width, height);
      ctx.drawImage(old.canvas, 0, 0);
      ctx.drawImage(
        picture.canvas,
        0,
        overlap,
        picture.canvas.width,
        picture.canvas.height - overlap,
        0,
        old.canvas.height,
        old.canvas.width,
        picture.canvas.height - overlap,
      );
      old.native.push(
        ...picture.native.map((l) => ({ ...l, y: l.y + old.canvas.height - overlap })),
      );
      old.canvas = joined;
      old.last = picture.page;
      old.atEnd = picture.y + picture.height >= picture.pageHeight - 3;
      old.joined = true;
      if (!old.warnings.length)
        old.warnings.push(
          t('Khung ảnh được nối qua trang; hãy đối chiếu đủ đầu câu và các lựa chọn.'),
        );
      return;
    }
    await this.flush();
    this.pending = {
      canvas: picture.canvas,
      label: '',
      first: picture.page,
      last: picture.page,
      atEnd: picture.y + picture.height >= picture.pageHeight - 3,
      caption: [],
      captionLabels: [],
      captionIds: [],
      joined: false,
      warnings: picture.rotated
        ? [t('Khung có phép xoay; cần kiểm tra hướng đọc và phần ghép.')]
        : [],
      native: picture.native,
    };
  }
  async page(page: PDFPageProxy, number: number, fallback: (text: string) => Promise<void>) {
    this.options.signal?.throwIfAborted();
    const viewport = page.getViewport({ scale: 1 }),
      scale = Math.min(1.6, Math.sqrt(4_000_000 / (viewport.width * viewport.height))),
      rendered = page.getViewport({ scale });
    const canvas = createCanvas(Math.ceil(rendered.width), Math.ceil(rendered.height));
    let operations: PDFOperatorList | undefined;
    // The public render filter supplies the render operator list. Its image IDs
    // match page.objs; a separate getOperatorList call can use different IDs.
    await page.render({
      canvas: canvas as any,
      canvasContext: canvas.getContext('2d') as any,
      viewport: rendered,
      operationsFilter: (_, list) => {
        operations = list;
        return true;
      },
    }).promise;
    if (!operations) {
      await fallback('');
      return;
    }
    const { OPS } = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const styled: import('../shared/model.js').Emphasis[] = [];
    let red = false,
      bold = false;
    const styles: { red: boolean; bold: boolean }[] = [];
    for (let i = 0; i < operations.fnArray.length; i++) {
      const op = operations.fnArray[i],
        a = operations.argsArray[i];
      if (op === OPS.save) styles.push({ red, bold });
      else if (op === OPS.restore) {
        const old = styles.pop();
        red = old?.red ?? false;
        bold = old?.bold ?? false;
      } else if (op === OPS.setFillRGBColor) {
        const v = typeof a[0] === 'string' ? a[0] : null;
        const c = v ? parseInt(v.replace('#', ''), 16) : 0;
        const r = v ? c >> 16 : a[0],
          g = v ? (c >> 8) & 255 : a[1],
          b = v ? c & 255 : a[2];
        red = r > g * 1.5 && r > b * 1.5 && r > (r <= 1 ? 0.45 : 120);
      } else if (op === OPS.setFillGray || op === OPS.setFillCMYKColor) red = false;
      else if (op === OPS.setFont) {
        try {
          const f = page.commonObjs.get(a[0]);
          bold = !!f.bold || /bold|black|heavy/i.test(f.name ?? '');
        } catch {
          bold = false;
        }
      } else if (op === OPS.showText || op === OPS.showSpacedText) {
        const t = (a[0] ?? [])
          .filter((g: any) => g && typeof g === 'object')
          .map((g: any) => g.unicode ?? '')
          .join('');
        if (t && red) styled.push({ text: t, kind: 'red' });
        if (t && bold) styled.push({ text: t, kind: 'bold' });
      }
    }
    this.pageEmphasis.set(number, styled);
    const content = await page.getTextContent(),
      extracted = pdfText(content, operations, OPS);
    const native = mergeTextRows(
      extracted.segments.map((s) => {
        const a = viewport.convertToViewportPoint(s.x, s.y - s.height * 0.2),
          b = viewport.convertToViewportPoint(s.x + s.width, s.y + s.height * 0.8);
        return {
          text: s.text,
          x: Math.min(a[0], b[0]),
          y: Math.min(a[1], b[1]),
          width: Math.abs(b[0] - a[0]),
          height: Math.abs(b[1] - a[1]),
        };
      }),
    );
    const pictures: Picture[] = [];
    let matrix = [1, 0, 0, 1, 0, 0];
    const stack: number[][] = [];
    for (let i = 0; i < operations.fnArray.length; i++) {
      const op = operations.fnArray[i],
        a = operations.argsArray[i];
      if (op === OPS.save || op === OPS.paintFormXObjectBegin) {
        stack.push([...matrix]);
        if (op === OPS.paintFormXObjectBegin && a?.[0]) matrix = multiply(matrix, a[0]);
      } else if (op === OPS.restore || op === OPS.paintFormXObjectEnd)
        matrix = stack.pop() ?? [1, 0, 0, 1, 0, 0];
      else if (op === OPS.transform) matrix = multiply(matrix, a);
      else if (op === OPS.paintImageXObject || op === OPS.paintInlineImageXObject) {
        let image: any;
        try {
          image =
            op === OPS.paintInlineImageXObject
              ? a[0]
              : (String(a[0]).startsWith('g_') ? page.commonObjs : page.objs).get(a[0]);
        } catch {
          continue;
        }
        const pts = [
          [0, 0],
          [1, 0],
          [0, 1],
          [1, 1],
        ].map(([x, y]) =>
          viewport.convertToViewportPoint(
            matrix[0] * x + matrix[2] * y + matrix[4],
            matrix[1] * x + matrix[3] * y + matrix[5],
          ),
        );
        const x = Math.min(...pts.map((p) => p[0])),
          y = Math.min(...pts.map((p) => p[1])),
          width = Math.max(...pts.map((p) => p[0])) - x,
          height = Math.max(...pts.map((p) => p[1])) - y;
        const visibleWidth = Math.min(viewport.width, x + width) - Math.max(0, x),
          visibleHeight = Math.min(viewport.height, y + height) - Math.max(0, y);
        // Some exporters repeat the preceding tile entirely above the next page.
        // It is an invisible drawing operation, not another question fragment.
        if (
          visibleWidth < 1 ||
          visibleHeight < 1 ||
          width * height < viewport.width * viewport.height * 0.005 ||
          width < viewport.width * 0.12
        )
          continue;
        const source = pixels(image);
        if (!source) {
          this.warnings.push(
            t('Trang {0}: ảnh không lấy được dữ liệu gốc; cần đối chiếu.', number),
          );
          continue;
        }
        const inside = native.filter(
          (l) =>
            l.x + l.width / 2 >= x &&
            l.x + l.width / 2 <= x + width &&
            l.y + l.height / 2 >= y &&
            l.y + l.height / 2 <= y + height,
        );
        if (inside.length) {
          const left = Math.max(0, x),
            top = Math.max(0, y),
            right = Math.min(viewport.width, x + width),
            bottom = Math.min(viewport.height, y + height);
          // Keep the composite visible page, including native text drawn over a
          // background picture. Raw pixels alone would silently lose that text.
          source
            .getContext('2d')
            .drawImage(
              canvas,
              left * scale,
              top * scale,
              (right - left) * scale,
              (bottom - top) * scale,
              ((left - x) * source.width) / width,
              ((top - y) * source.height) / height,
              ((right - left) * source.width) / width,
              ((bottom - top) * source.height) / height,
            );
        }
        pictures.push({
          canvas: source,
          x,
          y,
          width,
          height,
          page: number,
          pageHeight: viewport.height,
          rotated: Math.abs(matrix[1]) + Math.abs(matrix[2]) > 0.01,
          native: inside.map((l) => ({
            ...l,
            x: ((l.x - x) * source.width) / width,
            y: ((l.y - y) * source.height) / height,
            width: (l.width * source.width) / width,
            height: (l.height * source.height) / height,
          })),
        });
      }
    }
    if (!pictures.length) {
      const plain = layoutText(readingOrder(native)) || extracted.text;
      // A native continuation immediately before the next picture belongs to
      // the preceding frame, not to a new question inferred from its words.
      if (this.pending && number === this.pending.last + 1 && native.length) {
        await this.appendNative(readingOrder(native), canvas, scale, number);
      } else await fallback(plain);
      return;
    }
    const outside = native.filter(
      (l) =>
        !pictures.some((p) => {
          const cx = l.x + l.width / 2,
            cy = l.y + l.height / 2;
          return cx >= p.x && cx <= p.x + p.width && cy >= p.y && cy <= p.y + p.height;
        }),
    );
    type Event = LayoutLine & { picture?: Picture };
    const events: Event[] = [
      ...pictures.map((p, i) => ({
        text: `Question ${i + 1}. image`,
        x: p.x,
        y: Math.max(0, p.y),
        width: p.width,
        height: Math.min(p.height, viewport.height),
        picture: p,
      })),
      ...outside,
    ];
    const ordered = readingOrder(events);
    let textRows: LayoutLine[] = [];
    const flushRows = async () => {
      if (!textRows.length) return;
      await this.appendNative(textRows, canvas, scale, number);
      textRows = [];
    };
    for (const event of ordered) {
      if (event.picture) {
        await flushRows();
        await this.picture(event.picture);
      } else textRows.push(event);
    }
    await flushRows();
  }
  private async appendNative(rows: LayoutLine[], canvas: Canvas, scale: number, page: number) {
    const start = rows.findIndex((r) =>
      /^(?:câu(?:\s+hỏi)?|question|問)\s*\d+\s*[.:)]/iu.test(r.text.trim()),
    );
    const captionRows = this.pending ? (start < 0 ? rows : rows.slice(0, start)) : [];
    if (this.pending && captionRows.length) {
      this.pending.caption.push(layoutText(captionRows));
      this.pending.captionLabels.push(t('Trang {0}', page));
      await this.captureCaption(canvas, scale, captionRows, page);
    }
    if (!this.pending || start >= 0) {
      await this.flush();
      const text = layoutText(start >= 0 ? rows.slice(start) : rows);
      if (text.trim()) this.units.push({ label: t('Trang {0}', page), text });
    }
  }
  private async captureCaption(canvas: Canvas, scale: number, rows: LayoutLine[], page: number) {
    if (!this.pending || !rows.length) return;
    const x = Math.max(0, Math.floor(Math.min(...rows.map((r) => r.x)) * scale) - 5),
      y = Math.max(0, Math.floor(Math.min(...rows.map((r) => r.y)) * scale) - 5);
    const right = Math.min(
        canvas.width,
        Math.ceil(Math.max(...rows.map((r) => r.x + r.width)) * scale) + 5,
      ),
      bottom = Math.min(
        canvas.height,
        Math.ceil(Math.max(...rows.map((r) => r.y + r.height)) * scale) + 5,
      );
    if (right <= x || bottom <= y) return;
    const crop = createCanvas(right - x, bottom - y);
    crop
      .getContext('2d')
      .drawImage(canvas, x, y, right - x, bottom - y, 0, 0, crop.width, crop.height);
    const id = await this.assets.capture(
      crop,
      t('Trang {0} · vùng chữ cạnh ảnh', page),
      'evidence',
    );
    if (id) this.pending.captionIds.push(id);
  }
  async finish() {
    await this.flush();
    for (const unit of this.units) {
      const page = Number(unit.label.match(/Trang (\d+)/)?.[1]);
      unit.emphasis = [...(unit.emphasis ?? []), ...(this.pageEmphasis.get(page) ?? [])];
    }
    return this.units;
  }
}

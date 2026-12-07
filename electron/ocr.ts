import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { createWorker, OEM, type Worker } from 'tesseract.js';
import { readingOrder, layoutText, type LayoutLine } from './layout.js';

const require = createRequire(import.meta.url);
const unpacked = (value: string) => value.replace(/app\.asar([\\/])/, 'app.asar.unpacked$1');
export type ReadOptions = {
  signal?: AbortSignal;
  onProgress?: (message: string) => void;
  onAsset?: (asset: import('../shared/model.js').SourceAsset, data: Buffer) => Promise<void>;
};

export class LocalOCR {
  private worker: Worker | null = null;
  private currentLabel = '';
  private terminated = false;
  constructor(private options: ReadOptions = {}) {}
  async recognize(image: Buffer, label: string) {
    this.options.signal?.throwIfAborted();
    this.currentLabel = label;
    this.options.onProgress?.(`OCR trên máy · ${label} · đang khởi động…`);
    if (!this.worker) {
      const workerPath = unpacked(
        path.join(
          path.dirname(require.resolve('tesseract.js/package.json')),
          'src/worker-script/node/index.js',
        ),
      );
      const langPath = unpacked(
        path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../resources/ocr'),
      );
      this.worker = await createWorker(['vie', 'eng', 'jpn'], OEM.LSTM_ONLY, {
        workerPath,
        langPath,
        gzip: false,
        cacheMethod: 'none',
        logger: (message) => {
          if (message.status === 'recognizing text')
            this.options.onProgress?.(
              `OCR trên máy · ${this.currentLabel} · ${Math.round(message.progress * 100)}%`,
            );
        },
        errorHandler: () => {},
      });
      if (this.options.signal?.aborted) {
        await this.close();
        this.options.signal.throwIfAborted();
      }
    }
    const worker = this.worker;
    const aborted = new Promise<never>((_, reject) => {
      const handler = () => {
        void this.close();
        reject(new Error('Đã dừng đọc tài liệu.'));
      };
      this.options.signal?.addEventListener('abort', handler, { once: true });
      this.removeAbort = () => this.options.signal?.removeEventListener('abort', handler);
    });
    try {
      const { data } = await Promise.race([
        worker.recognize(image, {}, { text: true, blocks: true }),
        aborted,
      ]);
      const lines: LayoutLine[] = (data.blocks ?? []).flatMap((b) =>
        b.paragraphs.flatMap((p) =>
          p.lines.map((l) => ({
            text: l.text
              .trim()
              .replace(
                /([\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])[ \t]+(?=[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])/gu,
                '$1',
              ),
            x: l.bbox.x0,
            y: l.bbox.y0,
            width: l.bbox.x1 - l.bbox.x0,
            height: l.bbox.y1 - l.bbox.y0,
            confidence: l.confidence,
          })),
        ),
      );
      const ordered = readingOrder(lines);
      return {
        text: ordered.length ? layoutText(ordered) : data.text.trim(),
        confidence: data.confidence,
        lines: ordered,
      };
    } finally {
      this.removeAbort?.();
    }
  }
  private removeAbort?: () => void;
  async close() {
    if (this.worker && !this.terminated) {
      this.terminated = true;
      await this.worker.terminate();
      this.worker = null;
    }
  }
}

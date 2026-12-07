import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { createWorker, OEM, type Worker } from 'tesseract.js';

const require = createRequire(import.meta.url);
const unpacked = (value: string) => value.replace(/app\.asar([\\/])/, 'app.asar.unpacked$1');
export type ReadOptions = { signal?: AbortSignal; onProgress?: (message: string) => void };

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
      this.worker = await createWorker(['vie', 'eng'], OEM.LSTM_ONLY, {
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
      const { data } = await Promise.race([worker.recognize(image), aborted]);
      return { text: data.text.trim(), confidence: data.confidence };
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

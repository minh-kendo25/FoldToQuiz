import { t } from '../shared/i18n.js';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import AdmZip from 'adm-zip';
import { LocalOCR, type ReadOptions } from './ocr.js';
import type { DocumentData, SourceUnit } from '../shared/model.js';
import { readOffice } from './office-layout.js';
import { PdfFrames } from './pdf-frames.js';
import { AssetCollector } from './media.js';

const MAX_FILE = 40 * 1024 * 1024;
const MAX_TEXT = 600_000;
function inspectZip(buffer: Buffer) {
  const zip = new AdmZip(buffer);
  const entries = zip.getEntries();
  if (entries.length > 5000 || entries.reduce((n, e) => n + e.header.size, 0) > 100 * 1024 * 1024)
    throw new Error(t('Tài liệu giải nén quá lớn. Hãy chia thành các file nhỏ hơn.'));
  return zip;
}
export async function parseDocument(
  filePath: string,
  options: ReadOptions = {},
): Promise<DocumentData> {
  const ocr = new LocalOCR(options);
  try {
    return await parseContent(filePath, options, ocr);
  } finally {
    await ocr.close();
  }
}
async function parseContent(
  filePath: string,
  options: ReadOptions,
  ocr: LocalOCR,
): Promise<DocumentData> {
  options.signal?.throwIfAborted();
  const ext = path.extname(filePath).toLowerCase();
  if (!['.pdf', '.docx', '.pptx', '.txt'].includes(ext))
    throw new Error(
      t(
        'Chọn PDF, Word .docx, PowerPoint .pptx hoặc TXT. File .doc/.ppt cũ cần lưu lại thành .docx/.pptx.',
      ),
    );
  if ((await stat(filePath)).size > MAX_FILE)
    throw new Error(t('File tối đa 40 MB. Hãy chia tài liệu thành các phần nhỏ hơn.'));
  const buffer = await readFile(filePath);
  let units: SourceUnit[] = [];
  const warnings: string[] = [];
  let ocrCount = 0;
  const assets = new AssetCollector(options, warnings);
  const recognize = async (image: Buffer, label: string) => {
    if (++ocrCount > 500)
      throw new Error(t('Mỗi tài liệu tối đa 500 khung/trang OCR. Hãy chia tài liệu nhỏ hơn.'));
    const result = await ocr.recognize(image, label);
    if (result.confidence < 65 && result.text)
      warnings.push(t('{0}: chữ nhận dạng có thể chưa chính xác. Hãy đối chiếu ảnh gốc.', label));
    return result;
  };
  if (ext === '.pdf') {
    const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const task = getDocument({
      data: new Uint8Array(buffer),
      useSystemFonts: true,
      isOffscreenCanvasSupported: false,
      maxImageSize: 20_000_000,
    });
    const doc = await task.promise;
    try {
      if (doc.numPages > 400) throw new Error(t('PDF tối đa 400 trang. Hãy chọn phần cần ôn.'));
      const frames = new PdfFrames(recognize, assets, options, warnings);
      let characters = 0;
      for (let i = 1; i <= doc.numPages; i++) {
        options.signal?.throwIfAborted();
        options.onProgress?.(t('Đang đọc PDF · trang {0}/{1}', i, doc.numPages));
        const page = await doc.getPage(i);
        await frames.page(page, i, async (text) => {
          if (text.trim()) frames.units.push({ label: t('Trang {0}', i), text });
          else warnings.push(t('Trang {0} không nhận dạng được chữ.', i));
        });
        page.cleanup();
        characters = frames.units.reduce(
          (n, u) => n + u.text.length + (u.frame?.caption.length ?? 0),
          0,
        );
        if (characters > MAX_TEXT)
          throw new Error(t('Tài liệu có quá nhiều nội dung. Hãy chia nhỏ trước khi nhập.'));
      }
      units = await frames.finish();
    } finally {
      await task.destroy();
    }
  } else if (ext === '.docx' || ext === '.pptx') {
    units = await readOffice(inspectZip(buffer), ext, recognize, warnings, options.signal, assets);
  } else {
    units = [
      {
        label: t('Văn bản'),
        text: buffer
          .toString('utf8')
          .replace(/^\uFEFF/, '')
          .trim(),
      },
    ];
  }
  if (ocrCount)
    warnings.push(
      t(
        'Đã OCR {0} trang/ảnh trên máy. Ảnh gốc được giữ để đối chiếu, gồm hình vẽ/công thức. Chữ mờ, chữ viết tay và bố cục phức tạp cần đối chiếu bản gốc.',
        ocrCount,
      ),
    );
  units = units.filter((u) => u.text.trim() || u.frame);
  const characters = units.reduce((n, u) => n + u.text.length + (u.frame?.caption.length ?? 0), 0);
  if (!characters && !units.some((u) => u.frame))
    throw new Error(
      t('Không tìm thấy văn bản sau khi đọc/OCR. Hãy dùng ảnh rõ hơn hoặc tài liệu có phần chữ.'),
    );
  if (characters > MAX_TEXT)
    throw new Error(t('Tài liệu vượt 600.000 ký tự. Hãy chia nhỏ trước khi nhập.'));
  return {
    id: randomUUID(),
    fileName: path.basename(filePath),
    units,
    characters,
    warnings: warnings.slice(0, 20),
    assets: assets.assets,
  };
}

import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import AdmZip from 'adm-zip';
import { createCanvas } from '@napi-rs/canvas';
import { LocalOCR, type ReadOptions } from './ocr.js';
import type { DocumentData, SourceUnit } from '../shared/model.js';
import { readOffice } from './office-layout.js';
import { pdfText, hasSubstantialImage } from './pdf-text.js';
import { mergeTextRows, readingOrder, overlayNative, layoutText } from './layout.js';

const MAX_FILE = 40 * 1024 * 1024;
const MAX_TEXT = 600_000;
function inspectZip(buffer: Buffer) {
  const zip = new AdmZip(buffer);
  const entries = zip.getEntries();
  if (entries.length > 5000 || entries.reduce((n, e) => n + e.header.size, 0) > 100 * 1024 * 1024)
    throw new Error('Tài liệu giải nén quá lớn. Hãy chia thành các file nhỏ hơn.');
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
      'Chọn PDF, Word .docx, PowerPoint .pptx hoặc TXT. File .doc/.ppt cũ cần lưu lại thành .docx/.pptx.',
    );
  if ((await stat(filePath)).size > MAX_FILE)
    throw new Error('File tối đa 40 MB. Hãy chia tài liệu thành các phần nhỏ hơn.');
  const buffer = await readFile(filePath);
  let units: SourceUnit[] = [];
  const warnings: string[] = [];
  let ocrCount = 0;
  const recognize = async (image: Buffer, label: string) => {
    if (++ocrCount > 80)
      throw new Error('Mỗi tài liệu tối đa 80 trang/ảnh OCR. Hãy chia tài liệu nhỏ hơn.');
    const result = await ocr.recognize(image, label);
    if (result.confidence < 65 && result.text)
      warnings.push(`${label}: chữ nhận dạng có thể chưa chính xác. Hãy đối chiếu ảnh gốc.`);
    return result;
  };
  if (ext === '.pdf') {
    const { getDocument, OPS } = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const task = getDocument({ data: new Uint8Array(buffer), useSystemFonts: true });
    const doc = await task.promise;
    try {
      if (doc.numPages > 400) throw new Error('PDF tối đa 400 trang. Hãy chọn phần cần ôn.');
      let length = 0;
      let emphasized = 0;
      for (let i = 1; i <= doc.numPages; i++) {
        options.signal?.throwIfAborted();
        options.onProgress?.(`Đang đọc PDF · trang ${i}/${doc.numPages}`);
        const page = await doc.getPage(i);
        const content = await page.getTextContent();
        const operators = await page.getOperatorList();
        const extracted = pdfText(content, operators, OPS);
        const nativeViewport = page.getViewport({ scale: 1 });
        const native = mergeTextRows(
          extracted.segments.map((s) => {
            const r = [
              ...nativeViewport.convertToViewportPoint(s.x, s.y - s.height * 0.2),
              ...nativeViewport.convertToViewportPoint(s.x + s.width, s.y + s.height * 0.8),
            ];
            return {
              text: s.text,
              x: Math.min(r[0], r[2]),
              y: Math.min(r[1], r[3]),
              width: Math.abs(r[2] - r[0]),
              height: Math.abs(r[3] - r[1]),
            };
          }),
        );
        let text = layoutText(readingOrder(native)) || extracted.text;
        emphasized += extracted.emphasized;
        let usedOCR = false;
        const imageOperators = new Set([
          OPS.paintImageXObject,
          OPS.paintInlineImageXObject,
          OPS.paintImageMaskXObject,
        ]);
        const hasImage =
          operators.fnArray.some((op) => imageOperators.has(op)) &&
          (text.length < 80 ||
            hasSubstantialImage(operators, OPS, nativeViewport.width * nativeViewport.height));
        let confidence: number | undefined;
        if (hasImage) {
          const initial = page.getViewport({ scale: 1 });
          const scale = Math.min(2.2, Math.sqrt(4_000_000 / (initial.width * initial.height)));
          const viewport = page.getViewport({ scale });
          const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
          await page.render({
            canvas: canvas as any,
            canvasContext: canvas.getContext('2d') as any,
            viewport,
          }).promise;
          const recognized = await recognize(
            canvas.toBuffer('image/png'),
            `Trang ${i}/${doc.numPages}`,
          );
          if (recognized.text) {
            const merged = recognized.lines.length
              ? overlayNative(
                  recognized.lines.map((l) => ({
                    ...l,
                    x: l.x / scale,
                    y: l.y / scale,
                    width: l.width / scale,
                    height: l.height / scale,
                  })),
                  native,
                )
              : [];
            text = merged.length ? layoutText(merged) : recognized.text + '\n' + text;
            usedOCR = true;
            confidence = recognized.confidence;
          }
        }
        if (text) units.push({ label: `Trang ${i}${usedOCR ? ' · OCR' : ''}`, text, confidence });
        else warnings.push(`Trang ${i} không nhận dạng được chữ.`);
        length += text.length;
        if (length > MAX_TEXT)
          throw new Error('Tài liệu có quá nhiều nội dung. Hãy chia nhỏ trước khi nhập.');
        page.cleanup();
      }
      if (emphasized)
        warnings.push(
          'Từ tiếng Nhật có gạch chân nhận diện được được đặt trong 【…】 để giữ rõ phần cần trả lời. Hãy đối chiếu bản gốc nếu định dạng khác bị mất.',
        );
    } finally {
      await task.destroy();
    }
  } else if (ext === '.docx' || ext === '.pptx') {
    units = await readOffice(inspectZip(buffer), ext, recognize, warnings, options.signal);
  } else {
    units = [
      {
        label: 'Văn bản',
        text: buffer
          .toString('utf8')
          .replace(/^\uFEFF/, '')
          .trim(),
      },
    ];
  }
  if (ocrCount)
    warnings.push(
      `Đã OCR ${ocrCount} trang/ảnh trên máy. OCR lấy phần chữ; hình vẽ/công thức chưa được giữ nguyên trong câu hỏi. Chữ mờ, chữ viết tay và bố cục phức tạp cần đối chiếu bản gốc.`,
    );
  units = units.filter((u) => u.text.trim());
  const characters = units.reduce((n, u) => n + u.text.length, 0);
  if (!characters)
    throw new Error(
      'Không tìm thấy văn bản sau khi đọc/OCR. Hãy dùng ảnh rõ hơn hoặc tài liệu có phần chữ.',
    );
  if (characters > MAX_TEXT)
    throw new Error('Tài liệu vượt 600.000 ký tự. Hãy chia nhỏ trước khi nhập.');
  return {
    id: randomUUID(),
    fileName: path.basename(filePath),
    units,
    characters,
    warnings: warnings.slice(0, 12),
  };
}

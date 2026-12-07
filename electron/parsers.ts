import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
import mammoth from 'mammoth';
import AdmZip from 'adm-zip';
import { XMLParser } from 'fast-xml-parser';
import { createCanvas } from '@napi-rs/canvas';
import { LocalOCR, type ReadOptions } from './ocr.js';
import type { DocumentData, SourceUnit } from '../shared/model.js';
import { pdfText } from './pdf-text.js';

const MAX_FILE = 40 * 1024 * 1024;
const MAX_TEXT = 600_000;
function inspectZip(buffer: Buffer) {
  const zip = new AdmZip(buffer);
  const entries = zip.getEntries();
  if (entries.length > 5000 || entries.reduce((n, e) => n + e.header.size, 0) > 100 * 1024 * 1024)
    throw new Error('Tài liệu giải nén quá lớn. Hãy chia thành các file nhỏ hơn.');
  return zip;
}
function xmlText(node: unknown): string[] {
  if (Array.isArray(node)) return node.flatMap(xmlText);
  if (!node || typeof node !== 'object') return [];
  const out: string[] = [];
  for (const [key, value] of Object.entries(node)) {
    if (key === 'a:t') {
      const leaves = Array.isArray(value) ? value : [value];
      for (const leaf of leaves)
        if (leaf && typeof leaf === 'object' && '#text' in leaf) out.push(String(leaf['#text']));
    } else if (key !== ':@') out.push(...xmlText(value));
  }
  return out;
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
    return result.text;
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
        let text = extracted.text;
        emphasized += extracted.emphasized;
        let usedOCR = false;
        const imageOperators = new Set([
          OPS.paintImageXObject,
          OPS.paintInlineImageXObject,
          OPS.paintImageMaskXObject,
        ]);
        const hasImage = text.length < 80 && operators.fnArray.some((op) => imageOperators.has(op));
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
          if (recognized.length > text.length) {
            text = recognized;
            usedOCR = true;
          }
        }
        if (text) units.push({ label: `Trang ${i}${usedOCR ? ' · OCR' : ''}`, text });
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
  } else if (ext === '.docx') {
    inspectZip(buffer);
    const result = await mammoth.extractRawText({ buffer });
    const paragraphs = result.value
      .split(/\n\s*\n/)
      .map((t) => t.trim())
      .filter(Boolean);
    let text = '';
    let start = 1;
    paragraphs.forEach((p, i) => {
      if (text.length + p.length > 8000 && text) {
        units.push({ label: `Đoạn ${start}–${i}`, text });
        text = '';
        start = i + 1;
      }
      text += p + '\n\n';
    });
    if (text.trim()) units.push({ label: `Đoạn ${start}–${paragraphs.length}`, text: text.trim() });
    if (result.messages.length)
      warnings.push(
        'Một số định dạng Word không được giữ lại. Kiểm tra công thức, bảng và hình ảnh trong bản gốc.',
      );
  } else if (ext === '.pptx') {
    const zip = inspectZip(buffer);
    const parser = new XMLParser({
      preserveOrder: true,
      ignoreAttributes: false,
      processEntities: false,
    });
    const regular = new XMLParser({ ignoreAttributes: false, processEntities: false });
    const presentation = zip.getEntry('ppt/presentation.xml');
    const rels = zip.getEntry('ppt/_rels/presentation.xml.rels');
    let slidePaths: string[] = [];
    if (presentation && rels) {
      const ids = regular.parse(presentation.getData().toString())?.['p:presentation']?.[
        'p:sldIdLst'
      ]?.['p:sldId'];
      const relations = regular.parse(rels.getData().toString())?.Relationships?.Relationship;
      const rs = relations ? (Array.isArray(relations) ? relations : [relations]) : [];
      for (const id of ids ? (Array.isArray(ids) ? ids : [ids]) : []) {
        const rel = rs.find((r: Record<string, string>) => r['@_Id'] === id['@_r:id']);
        if (rel && rel['@_TargetMode'] !== 'External')
          slidePaths.push(path.posix.normalize(path.posix.join('ppt', rel['@_Target'])));
      }
    }
    if (!slidePaths.length)
      slidePaths = zip
        .getEntries()
        .map((e) => e.entryName)
        .filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
        .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    for (const [i, p] of slidePaths.entries()) {
      const entry = zip.getEntry(p);
      if (!entry) continue;
      const text = xmlText(parser.parse(entry.getData().toString())).join('\n').trim();
      if (text) units.push({ label: `Slide ${i + 1}`, text });
      else warnings.push(`Slide ${i + 1} không có văn bản đọc được.`);
    }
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
  if (ext === '.docx' || ext === '.pptx') {
    const zip = inspectZip(buffer);
    const prefix = ext === '.docx' ? 'word' : 'ppt';
    const images = zip
      .getEntries()
      .filter((entry) =>
        new RegExp(`^${prefix}/media/[^/]+\\.(?:png|jpe?g|bmp|tiff?|webp)$`, 'i').test(
          entry.entryName,
        ),
      );
    const seen = new Set<string>();
    for (const [index, entry] of images.entries()) {
      options.signal?.throwIfAborted();
      const label = `Ảnh ${index + 1} trong ${ext === '.docx' ? 'Word' : 'PowerPoint'} · OCR`;
      const image = entry.getData();
      const fingerprint = createHash('sha256').update(image).digest('hex');
      if (seen.has(fingerprint)) continue;
      seen.add(fingerprint);
      let text: string;
      try {
        text = await recognize(image, label);
      } catch (error) {
        if (options.signal?.aborted || ocrCount > 80) throw error;
        warnings.push(`${label}: không đọc được ảnh này.`);
        continue;
      }
      if (text) units.push({ label, text });
    }
    if (images.length)
      warnings.push(
        'Văn bản OCR từ ảnh Office được thêm sau phần chữ. Ảnh có thể là logo/biểu đồ; hãy kiểm tra thứ tự và công thức.',
      );
  }
  if (ocrCount)
    warnings.push(
      `Đã OCR ${ocrCount} trang/ảnh trên máy. Chữ mờ, bố cục nhiều cột, chữ viết tay và công thức có thể bị đọc sai.`,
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

import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import mammoth from 'mammoth';
import AdmZip from 'adm-zip';
import { XMLParser } from 'fast-xml-parser';
import type { DocumentData, SourceUnit } from '../shared/model.js';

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
export async function parseDocument(filePath: string): Promise<DocumentData> {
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
  if (ext === '.pdf') {
    const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const task = getDocument({ data: new Uint8Array(buffer), useSystemFonts: true });
    const doc = await task.promise;
    try {
      if (doc.numPages > 400) throw new Error('PDF tối đa 400 trang. Hãy chọn phần cần ôn.');
      let length = 0;
      for (let i = 1; i <= doc.numPages; i++) {
        const page = await doc.getPage(i);
        const content = await page.getTextContent();
        const text = content.items
          .map((item) => ('str' in item ? item.str + (item.hasEOL ? '\n' : ' ') : ''))
          .join('')
          .trim();
        if (text) units.push({ label: `Trang ${i}`, text });
        else warnings.push(`Trang ${i} không có văn bản đọc được (có thể là ảnh scan).`);
        length += text.length;
        if (length > MAX_TEXT)
          throw new Error('Tài liệu có quá nhiều nội dung. Hãy chia nhỏ trước khi nhập.');
        page.cleanup();
      }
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
    warnings.push('Chỉ lấy phần chữ trên slide; hình ảnh và biểu đồ chưa được nhận dạng.');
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
  units = units.filter((u) => u.text.trim());
  const characters = units.reduce((n, u) => n + u.text.length, 0);
  if (!characters)
    throw new Error(
      'Không tìm thấy văn bản. PDF scan hoặc slide chỉ có ảnh cần OCR; bản này chưa hỗ trợ OCR.',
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

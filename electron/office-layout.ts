import { t } from '../shared/i18n.js';
import path from 'node:path';
import { createHash } from 'node:crypto';
import type AdmZip from 'adm-zip';
import { XMLParser } from 'fast-xml-parser';
import type { SourceUnit, SourceFrame } from '../shared/model.js';
import type { AssetCollector } from './media.js';
import { parseAnswerSymbols } from '../shared/source-answers.js';
import { readingOrder } from './layout.js';

type Node = Record<string, any>;
type Part = {
  text?: string;
  emphasis?: import('../shared/model.js').Emphasis[];
  image?: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  confidence?: number;
  label?: string;
  frame?: SourceFrame;
};
type Recognize = (
  image: Buffer,
  label: string,
) => Promise<{
  text: string;
  confidence: number;
  emphasis?: import('../shared/model.js').Emphasis[];
}>;
const ordered = new XMLParser({
  preserveOrder: true,
  ignoreAttributes: false,
  processEntities: true,
  parseTagValue: false,
  trimValues: false,
});
const plain = new XMLParser({
  ignoreAttributes: false,
  processEntities: true,
  parseTagValue: false,
});
const array = <T>(value: T | T[] | undefined): T[] =>
  value === undefined ? [] : Array.isArray(value) ? value : [value];
function relationships(zip: AdmZip, file: string) {
  const entry = zip.getEntry(
    path.posix.join(path.posix.dirname(file), '_rels', path.posix.basename(file) + '.rels'),
  );
  const map = new Map<string, string>();
  if (entry)
    for (const rel of array<Node>(
      plain.parse(entry.getData().toString()).Relationships?.Relationship,
    )) {
      if (rel['@_TargetMode'] === 'External' || typeof rel['@_Target'] !== 'string') continue;
      const rawTarget = rel['@_Target'].replace(/\\/g, '/');
      const target = path.posix.normalize(
        rawTarget.startsWith('/')
          ? rawTarget.slice(1)
          : path.posix.join(path.posix.dirname(file), rawTarget),
      );
      // Never resolve relationship targets outside the Office package's content tree.
      if (/^(word|ppt)\//.test(target) && !target.includes('../')) map.set(rel['@_Id'], target);
    }
  return map;
}
function text(nodes: Node[], tag: string): string {
  return nodes
    .flatMap((node) =>
      Object.entries(node).flatMap(([key, value]) =>
        key === tag
          ? array<Node>(value).map((v) => String(v['#text'] ?? ''))
          : Array.isArray(value)
            ? [text(value, tag)]
            : [],
      ),
    )
    .join('');
}
function find(nodes: Node[], tag: string): Node | undefined {
  for (const node of nodes) {
    if (tag in node) return node;
    for (const value of Object.values(node))
      if (Array.isArray(value)) {
        const result = find(value, tag);
        if (result) return result;
      }
  }
}
function walkWord(
  nodes: Node[],
  rels: Map<string, string>,
  parts: Part[],
  comments: Map<string, string>,
  emitted: Set<string>,
  inCell = false,
) {
  for (const node of nodes)
    for (const [tag, children] of Object.entries(node)) {
      if (tag === ':@') continue;
      if (tag === 'mc:AlternateContent') {
        const choices = array<Node>(children);
        const usable =
          choices.find((choice) => {
            if (!choice['mc:Choice']) return false;
            const ref =
              find(choice['mc:Choice'], 'a:blip') ?? find(choice['mc:Choice'], 'v:imagedata');
            const id = ref?.[':@']?.['@_r:embed'] ?? ref?.[':@']?.['@_r:id'];
            return /\.(?:png|jpe?g|bmp|tiff?|webp)$/i.test(rels.get(id) ?? '');
          }) ??
          choices.find((c) => 'mc:Fallback' in c) ??
          choices[0];
        if (usable) walkWord([usable], rels, parts, comments, emitted, inCell);
      } else if (tag === 'w:r' && Array.isArray(children)) {
        const runText = text(children, 'w:t'),
          props = find(children, 'w:rPr')?.['w:rPr'] ?? [];
        const color = find(props, 'w:color')?.[':@']?.['@_w:val'];
        const bold = find(props, 'w:b'),
          enabled = bold && !['0', 'false', 'off'].includes(String(bold[':@']?.['@_w:val'] ?? '1'));
        const marks: import('../shared/model.js').Emphasis[] = [];
        if (isRed(color)) marks.push({ text: runText, kind: 'red' });
        if (enabled) marks.push({ text: runText, kind: 'bold' });
        const start = parts.length;
        walkWord(children, rels, parts, comments, emitted, inCell);
        if (parts[start]) parts[start].emphasis = marks;
      } else if (tag === 'w:t') parts.push({ text: text([node], 'w:t') });
      else if (tag === 'w:tab') parts.push({ text: '\t' });
      else if (tag === 'w:br' || tag === 'w:cr') parts.push({ text: '\n' });
      else if (tag === 'a:blip' || tag === 'v:imagedata') {
        const id = node[':@']?.['@_r:embed'] ?? node[':@']?.['@_r:id'];
        const image = rels.get(id);
        if (image) parts.push({ image });
      } else if (tag === 'w:commentRangeEnd' || tag === 'w:commentReference') {
        const id = node[':@']?.['@_w:id'];
        if (comments.has(id) && !emitted.has(id)) {
          parts.push({ text: '\n' + comments.get(id) + '\n', label: t('Chú thích Word {0}', id) });
          emitted.add(id);
        }
      } else if (Array.isArray(children)) {
        walkWord(children, rels, parts, comments, emitted, inCell || tag === 'w:tc');
        if (tag === 'w:p') parts.push({ text: inCell ? ' ' : '\n' });
        if (tag === 'w:tr') parts.push({ text: '\n' });
        if (tag === 'w:tc') parts.push({ text: '\t' });
      }
    }
}
function isRed(value: unknown) {
  if (typeof value !== 'string' || !/^#?[a-f0-9]{6}$/i.test(value)) return false;
  const n = parseInt(value.replace('#', ''), 16),
    r = n >> 16,
    g = (n >> 8) & 255,
    b = n & 255;
  return r > 120 && r > g * 1.5 && r > b * 1.5;
}
function styledSlide(ns: Node[]): import('../shared/model.js').Emphasis[] {
  const out: import('../shared/model.js').Emphasis[] = [];
  for (const node of ns)
    for (const [tag, value] of Object.entries(node))
      if (Array.isArray(value)) {
        if (tag === 'a:r') {
          const p = find(value, 'a:rPr'),
            props = p?.['a:rPr'] ?? [],
            t = text(value, 'a:t'),
            color = find(props, 'a:srgbClr')?.[':@']?.['@_val'];
          if (isRed(color)) out.push({ text: t, kind: 'red' });
          if (['1', 'true'].includes(String(p?.[':@']?.['@_b'])))
            out.push({ text: t, kind: 'bold' });
        } else out.push(...styledSlide(value));
      }
  return out;
}
function slideParts(
  nodes: Node[],
  rels: Map<string, string>,
  parts: Part[],
  offset = { x: 0, y: 0, sx: 1, sy: 1 },
) {
  for (const node of nodes)
    for (const [tag, children] of Object.entries(node)) {
      if (!Array.isArray(children)) continue;
      if (tag === 'p:sp' || tag === 'p:pic' || tag === 'p:graphicFrame' || tag === 'p:grpSp') {
        const transform =
          find(children, 'a:xfrm')?.['a:xfrm'] ?? find(children, 'p:xfrm')?.['p:xfrm'] ?? [];
        const off = find(transform, 'a:off')?.[':@'] ?? {};
        const x = offset.x + Number(off['@_x'] ?? 0) * offset.sx;
        const y = offset.y + Number(off['@_y'] ?? 0) * offset.sy;
        const extent = find(transform, 'a:ext')?.[':@'] ?? {};
        const box = {
          x,
          y,
          width: Math.max(1, Number(extent['@_cx'] ?? 0) * offset.sx),
          height: Math.max(1, Number(extent['@_cy'] ?? 0) * offset.sy),
        };
        if (tag === 'p:grpSp') {
          const ext = find(transform, 'a:ext')?.[':@'] ?? {};
          const childOff = find(transform, 'a:chOff')?.[':@'] ?? {};
          const childExt = find(transform, 'a:chExt')?.[':@'] ?? {};
          const sx = offset.sx * (Number(ext['@_cx']) / Number(childExt['@_cx']) || 1);
          const sy = offset.sy * (Number(ext['@_cy']) / Number(childExt['@_cy']) || 1);
          slideParts(
            children.filter((c) => !('p:grpSpPr' in c)),
            rels,
            parts,
            {
              x: x - Number(childOff['@_x'] ?? 0) * sx,
              y: y - Number(childOff['@_y'] ?? 0) * sy,
              sx,
              sy,
            },
          );
        } else if (tag === 'p:pic') {
          const blip = find(children, 'a:blip');
          const image = rels.get(blip?.[':@']?.['@_r:embed']);
          if (image) parts.push({ image, ...box });
        } else {
          const paragraphs: string[] = [];
          const table = find(children, 'a:tbl')?.['a:tbl'];
          const collect = (ns: Node[]) => {
            for (const n of ns)
              for (const [k, v] of Object.entries(n))
                if (Array.isArray(v)) {
                  if (k === 'a:p') paragraphs.push(text(v, 'a:t'));
                  else collect(v);
                }
          };
          if (table) {
            for (const row of table)
              if (row['a:tr'])
                paragraphs.push(
                  row['a:tr']
                    .filter((n: Node) => n['a:tc'])
                    .map((cell: Node) => text(cell['a:tc'], 'a:t'))
                    .join('\t'),
                );
          } else collect(children);
          if (paragraphs.length)
            parts.push({ text: paragraphs.join('\n'), emphasis: styledSlide(children), ...box });
        }
      } else slideParts(children, rels, parts, offset);
    }
}

export async function readOffice(
  zip: AdmZip,
  ext: '.docx' | '.pptx',
  recognize: Recognize,
  warnings: string[],
  signal?: AbortSignal,
  assets?: AssetCollector,
): Promise<SourceUnit[]> {
  const units: SourceUnit[] = [];
  const cache = new Map<
    string,
    { text: string; confidence: number; emphasis?: import('../shared/model.js').Emphasis[] }
  >();
  const referenced = new Set<string>();
  const consume = async (parts: Part[], label: string) => {
    const resolved: Part[] = [];
    for (const part of parts) {
      signal?.throwIfAborted();
      if (part.text !== undefined) {
        resolved.push(part);
        continue;
      }
      if (!part.image) continue;
      referenced.add(part.image);
      const entry = zip.getEntry(part.image);
      if (!entry || !/\.(?:png|jpe?g|bmp|tiff?|webp)$/i.test(part.image)) {
        warnings.push(
          t(
            '{0}: ảnh không được hỗ trợ hoặc thiếu dữ liệu ({1}).',
            label,
            path.posix.basename(part.image),
          ),
        );
        continue;
      }
      const image = entry.getData();
      const hash = createHash('sha256').update(image).digest('hex');
      let result = cache.get(hash);
      if (!result) {
        try {
          result = await recognize(image, `${label} · ${path.posix.basename(part.image)}`);
          cache.set(hash, result);
        } catch (error) {
          if (signal?.aborted || (error as Error).message.includes('tối đa 80')) throw error;
          warnings.push(t('{0}: không đọc được ảnh {1}.', label, path.posix.basename(part.image)));
          continue;
        }
      }
      // Cached OCR is reused at EVERY occurrence. Deduplicating image occurrences
      // loses question/answer associations when the same picture is reused.
      const imageId = await assets?.capture(image, label, 'question');
      if (result.text || imageId)
        resolved.push({
          ...part,
          image: undefined,
          text: result.text,
          confidence: result.confidence,
          emphasis: result.emphasis,
          label: t(
            '{0} · OCR {1} · vị trí {2}',
            label,
            path.posix.basename(part.image),
            resolved.length + 1,
          ),
          frame: {
            id: `${label}-image-${resolved.length + 1}`,
            label: t('{0} · ảnh {1}', label, resolved.length + 1),
            assetIds: imageId ? [imageId] : [],
            caption: '',
            captionLabel: label,
            warnings: [],
          },
        });
      else
        warnings.push(
          t(
            '{0}: ảnh {1} không đọc được chữ. Nội dung hình vẽ cần đối chiếu bản gốc.',
            label,
            path.posix.basename(part.image),
          ),
        );
    }
    const orderedParts =
      ext === '.pptx'
        ? readingOrder(
            resolved.map((p) => ({
              ...p,
              text: p.text ?? '',
              x: p.x ?? 0,
              y: p.y ?? 0,
              width: p.width ?? 1,
              height: p.height ?? 1,
            })),
          )
        : resolved;
    let buffer = '';
    let emphasis: import('../shared/model.js').Emphasis[] = [];
    const flush = () => {
      if (buffer.trim()) units.push({ label, text: buffer.trim(), emphasis });
      buffer = '';
      emphasis = [];
    };
    for (const part of orderedParts) {
      if (part.confidence !== undefined) {
        flush();
        units.push({
          label: part.label!,
          text: part.text!,
          confidence: part.confidence,
          emphasis: part.emphasis,
          frame: part.frame,
        });
      } else if (part.label) {
        flush();
        units.push({ label: part.label, text: part.text ?? '' });
      } else {
        buffer += (part.text ?? '') + (ext === '.pptx' ? '\n' : '');
        emphasis.push(...(part.emphasis ?? []));
      }
    }
    flush();
  };
  if (ext === '.docx') {
    const file = 'word/document.xml';
    const entry = zip.getEntry(file);
    if (entry) {
      const parts: Part[] = [];
      const comments = new Map<string, string>();
      const commentFile = zip.getEntry('word/comments.xml');
      if (commentFile) {
        const nodes = ordered.parse(commentFile.getData().toString());
        const list = find(nodes, 'w:comments')?.['w:comments'] ?? [];
        for (const c of list)
          if ('w:comment' in c) comments.set(c[':@']?.['@_w:id'], text(c['w:comment'], 'w:t'));
      }
      walkWord(
        ordered.parse(entry.getData().toString()),
        relationships(zip, file),
        parts,
        comments,
        new Set(),
      );
      await consume(parts, t('Word · nội dung theo thứ tự'));
    }
  } else {
    const presentation = zip.getEntry('ppt/presentation.xml');
    const rels = relationships(zip, 'ppt/presentation.xml');
    let slides = presentation
      ? array<Node>(
          plain.parse(presentation.getData().toString())?.['p:presentation']?.['p:sldIdLst']?.[
            'p:sldId'
          ],
        )
          .map((id) => rels.get(id['@_r:id']))
          .filter((s): s is string => !!s)
      : [];
    if (!slides.length)
      slides = zip
        .getEntries()
        .map((e) => e.entryName)
        .filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
        .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    for (const [index, file] of slides.entries()) {
      signal?.throwIfAborted();
      const entry = zip.getEntry(file);
      if (!entry) continue;
      const nodes = ordered.parse(entry.getData().toString());
      const parts: Part[] = [];
      slideParts(nodes, relationships(zip, file), parts);
      // File/XML order is drawing order, not reading order: a caption can appear
      // before its picture in XML while still being physically below it.
      parts.sort((a, b) => (a.y ?? 0) - (b.y ?? 0) || (a.x ?? 0) - (b.x ?? 0));
      if (!parts.length) {
        const fallback = text(nodes, 'a:t');
        if (fallback.trim()) parts.push({ text: fallback });
      }
      await consume(parts, `Slide ${index + 1}`);
    }
  }
  const prefix = ext === '.docx' ? 'word' : 'ppt';
  const orphanImages = zip
    .getEntries()
    .filter(
      (e) =>
        new RegExp(`^${prefix}/media/[^/]+\\.(?:png|jpe?g|bmp|tiff?|webp)$`, 'i').test(
          e.entryName,
        ) && !referenced.has(e.entryName),
    );
  if (orphanImages.length && !referenced.size && !units.length) {
    warnings.push(
      t(
        'Không có vị trí ảnh trong cấu trúc Office. Đọc ảnh riêng; không tự ghép với đáp án ngoài ảnh.',
      ),
    );
    await consume(
      orphanImages.map((e) => ({ image: e.entryName })),
      t('{0} · ảnh không có vị trí', ext === '.docx' ? 'Word' : 'PowerPoint'),
    );
  } else if (orphanImages.length)
    warnings.push(
      t(
        'Có {0} ảnh không xác định được vị trí; không tự chèn vào cuối đề để tránh ghép nhầm đáp án.',
        orphanImages.length,
      ),
    );
  const associated: SourceUnit[] = [];
  let current: SourceFrame | undefined;
  for (const unit of units) {
    if (unit.frame) {
      associated.push(unit);
      current = unit.frame;
      continue;
    }
    const first = unit.text.trimStart().split('\n')[0].trim();
    if (
      current &&
      (parseAnswerSymbols(first) ||
        /^(?:true|false)$/i.test(first) ||
        /^(?:đáp\s*án|answer|正解|答え)/iu.test(first))
    ) {
      const cut = unit.text.search(/\n\s*(?:câu\s*\d+|question\s*\d+|問\s*\d+)/iu);
      current.caption +=
        (current.caption ? '\n' : '') + (cut >= 0 ? unit.text.slice(0, cut) : unit.text);
      current.captionLabel = unit.label;
      if (cut >= 0) {
        associated.push({ ...unit, text: unit.text.slice(cut) });
        current = undefined;
      }
    } else {
      associated.push(unit);
      current = undefined;
    }
  }
  return associated;
}

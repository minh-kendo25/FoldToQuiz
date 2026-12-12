import { t } from '../shared/i18n.js';
import { applyFormatting } from './format-answers.js';
import { randomUUID } from 'node:crypto';
import type { DocumentData, OfflineImport, OfflineQuestion } from '../shared/model.js';
import { parseAnswerSymbols, expectedAnswers } from '../shared/source-answers.js';
import { correctAnswers } from '../shared/answers.js';

// Parse structure and original answers only. Never infer correctness from option content.
const ascii = (text: string) =>
  text.replace(/[Ａ-Ｚａ-ｚ０-９．：（）]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
const explicit =
  /^\s*(?:câu(?:\s+hỏi)?|question|q\s*[.:]?|問(?!題))\s*(\d{1,4})\s*[.:)\-]?\s*(.*)$/iu;
const bare = /^\s*(\d{1,4})\s*[.)]\s*(\S.*)$/u;
const section = /^\s*(?:phần|part|section|dạng|問題)\s*(?:\d+|[IVX]+)\b/iu;
const tableHeading =
  /^\s*(?:解答(?:一覧)?|答え一覧|answer\s*key|answers|(?:bảng\s+)?(?:tổng\s+hợp\s+)?đáp\s*án)(?:\s+tham\s+khảo)?\s*[:：]?\s*(?:[（(].*[）)]|[—–-]\s*\d+\s*(?:câu|questions)?)?\s*$/iu;
const localAnswer =
  /(?:đáp[^\S\r\n]*án(?:[^\S\r\n]*đúng)?|(?:correct[^\S\r\n]+)?answers?\b|正解|答え)[^\S\r\n]*(?:[:：=\-]|là|is|are)?[^\S\r\n]*([A-Ha-h1-8①②③④⑤⑥⑦⑧]+(?:[^\S\r\n]*(?:[,;+\/&]|and|và)[^\S\r\n]*[A-Ha-h1-8①②③④⑤⑥⑦⑧]+)*)(?=$|[\s。.,;])/iu;
const tablePair =
  /(?:^|[\s:：,;|])(?:(?:câu|question|問)\s*)?(\d{1,4})\s*[.\-:)]?\s*([A-Ha-h1-8①②③④⑤⑥⑦⑧]+(?:\s*[,;+\/&]\s*[A-Ha-h1-8①②③④⑤⑥⑦⑧]+)*)(?=$|[\s,;|])/giu;
const answerIndex = (s: string) => {
  const c = s.toUpperCase();
  return /^[A-H]$/.test(c)
    ? c.charCodeAt(0) - 65
    : /^[1-8]$/.test(c)
      ? Number(c) - 1
      : '①②③④⑤⑥⑦⑧'.indexOf(c);
};
type Marker = { index: number; end: number; value: number; family: 'letter' | 'number' };
function markers(text: string): Marker[] {
  return [
    ...text.matchAll(
      /(?<!\S)(?:\(([A-Ha-h1-8])\)|([A-Ha-h1-8])[.):：](?![a-z]\.)|([①②③④⑤⑥⑦⑧]))\s*/gu,
    ),
  ].map((m) => {
    const token = m[1] || m[2] || m[3];
    return {
      index: m.index,
      end: m.index + m[0].length,
      value: answerIndex(token),
      family: /^[A-Ha-h]$/.test(token) ? 'letter' : 'number',
    };
  });
}
function optionSequence(text: string): Marker[] | null {
  const all = markers(text);
  for (const family of ['letter', 'number'] as const) {
    const list = all.filter((m) => m.family === family);
    for (let i = 0; i <= list.length - 2; i++) {
      const sequence = list.slice(i);
      if (sequence.length <= 8 && sequence.every((m, j) => m.value === j)) return sequence;
    }
  }
  return null;
}

export function extractClassic(document: DocumentData): OfflineImport {
  const rows = document.units
    .flatMap((unit) =>
      unit.text.split(/\r?\n/).map((text) => ({
        text: ascii(text).trim(),
        label: unit.label,
        confidence: unit.confidence,
        scope: 0,
      })),
    )
    .filter(
      (row) =>
        row.text &&
        !/(?:\bPage\s+\d+\s+(?:of|\/)\s*\d+|^Trang\s+\d+\s*\/\s*\d+\s*$)/iu.test(row.text),
    );
  type Row = (typeof rows)[number];
  const bodyRows: Row[] = [];
  const answerTable = new Map<string, { values: number[]; row: Row }[]>();
  let inTable = false;
  let scope = 0;
  for (const row of rows) {
    if (section.test(row.text)) {
      scope++;
      inTable = false;
    }
    row.scope = scope;
    const heading =
      tableHeading.test(row.text) ||
      (/^(?:bảng\s+)?đáp\s*án\s*[:：]/iu.test(row.text) &&
        [...row.text.matchAll(tablePair)].length > 0);
    if (heading) inTable = true;
    else if (
      inTable &&
      explicit.test(row.text) &&
      /\p{L}/u.test(row.text.replace(explicit, '$2')) &&
      row.text.replace(tablePair, '').replace(/[\s,;|:：.()\-]/g, '')
    )
      inTable = false;
    if (inTable) {
      for (const match of row.text.matchAll(tablePair)) {
        const n = String(Number(match[1]));
        const values = answerTable.get(n) ?? [];
        const parsed = parseAnswerSymbols(match[2]);
        if (parsed) values.push({ values: parsed, row });
        answerTable.set(n, values);
      }
    } else bodyRows.push(row);
  }
  type Start = {
    index: number;
    end: number;
    number: string;
    heading: string;
    context: string;
    scope: number;
  };
  const starts: Start[] = [];
  const inferred = new Map<number, string>();
  for (let index = 1; index < bodyRows.length; index++) {
    const first = markers(bodyRows[index].text)[0];
    if (!first || first.value !== 0 || first.index !== 0) continue;
    let stem = index - 1;
    let hasNamedStem = false;
    for (let back = index - 1; back >= Math.max(0, index - 8); back--) {
      const t = bodyRows[back].text;
      if (explicit.test(t) || bare.test(t)) {
        hasNamedStem = true;
        break;
      }
      if (localAnswer.test(t) || markers(t).some((m) => m.index === 0) || section.test(t)) break;
      stem = back;
    }
    if (
      hasNamedStem ||
      stem < 0 ||
      localAnswer.test(bodyRows[stem].text) ||
      markers(bodyRows[stem].text).some((m) => m.index === 0) ||
      section.test(bodyRows[stem].text)
    )
      continue;
    inferred.set(stem, `auto-${inferred.size + 1}`);
  }
  let context = '';
  let sectionRows: string[] | null = null;
  for (const [index, row] of bodyRows.entries()) {
    if (section.test(row.text)) {
      if (starts.length && !sectionRows) starts[starts.length - 1].end = index;
      // A translated instruction immediately after a section title belongs to the same context.
      if (!sectionRows || !/^dạng/iu.test(row.text)) sectionRows = [];
      sectionRows.push(row.text);
      context = sectionRows.join('\n');
      continue;
    }
    const named = row.text.match(explicit);
    const numbered = row.text.match(bare);
    let match: RegExpMatchArray | string[] | null =
      named ?? (inferred.has(index) ? ['', inferred.get(index)!, row.text] : null);
    if (!match && numbered) {
      const previous = starts.at(-1);
      const previousBody = previous
        ? [previous.heading, ...bodyRows.slice(previous.index + 1, index).map((r) => r.text)].join(
            '\n',
          )
        : '';
      // Numeric options follow a stem; bare question numbers follow a completed option group.
      // Lettered incomplete questions can still be delimited by the next question number.
      if (
        sectionRows ||
        !previous ||
        (optionSequence(previousBody) &&
          Number(numbered[1]) !== optionSequence(previousBody)!.length + 1) ||
        markers(previousBody).some((m) => m.family === 'letter')
      )
        match = numbered;
    }
    if (match) {
      if (starts.length)
        starts[starts.length - 1].end = Math.min(starts[starts.length - 1].end, index);
      starts.push({
        index,
        end: bodyRows.length,
        number: inferred.has(index) ? match[1] : String(Number(match[1])),
        heading: match[2],
        context,
        scope: row.scope,
      });
      sectionRows = null;
    } else if (sectionRows) {
      sectionRows.push(row.text);
      context = sectionRows.join('\n').slice(0, 2000);
    }
  }
  const questions: OfflineQuestion[] = [];
  const origins: { number: string; question: OfflineQuestion; local: boolean; scope: number }[] =
    [];
  const skipped: OfflineImport['report']['skipped'] = [];
  const duplicateOptions: string[] = [];
  for (const start of starts) {
    const block = bodyRows.slice(start.index, start.end);
    const body = [start.heading, ...block.slice(1).map((r) => r.text)].join('\n');
    const localMatches = [...body.matchAll(new RegExp(localAnswer.source, 'giu'))];
    const local = localMatches[0];
    const explanationAt = body.search(
      /(?:^|\n)\s*(?:giải\s*thích|lời\s*giải|explanation|解説)\s*[:：]/iu,
    );
    const cuts = [local?.index ?? -1, explanationAt].filter((n) => n >= 0);
    const content = cuts.length ? body.slice(0, Math.min(...cuts)) : body;
    const optionsAt = optionSequence(content);
    if (!optionsAt) {
      skipped.push({
        number: start.number,
        reason: t('Chưa tách được nhóm 2–8 lựa chọn có nhãn liên tiếp.'),
      });
      continue;
    }
    const stem = content.slice(0, optionsAt[0].index).trim();
    const options = optionsAt.map((m, j) =>
      content.slice(m.end, optionsAt[j + 1]?.index ?? content.length).trim(),
    );
    if (!stem || options.some((o) => !o)) {
      skipped.push({
        number: start.number,
        reason: t('Nội dung câu hỏi hoặc lựa chọn đang trống.'),
      });
      continue;
    }
    const allEntries = answerTable.get(start.number) ?? [];
    const ownEntries = allEntries.filter((e) => e.row.scope === start.scope);
    const repeated = starts.filter((s) => s.number === start.number).length > 1;
    const entries =
      repeated && ownEntries.length ? ownEntries : repeated && local ? [] : allEntries;
    const tableSets = new Map(entries.map((e) => [e.values.join(','), e.values]));
    const localSets = new Map(
      localMatches
        .map((m) => parseAnswerSymbols(m[1]))
        .filter((v) => !!v)
        .map((v) => [v!.join(','), v!]),
    );
    const tableValues = tableSets.size === 1 ? [...tableSets.values()][0] : [];
    const localValues = localSets.size === 1 ? [...localSets.values()][0] : [];
    const conflict =
      [...localValues, ...tableValues].some((value) => value >= options.length) ||
      localSets.size > 1 ||
      tableSets.size > 1 ||
      (localValues.length > 0 &&
        tableValues.length > 0 &&
        localValues.join(',') !== tableValues.join(','));
    const answerValues = conflict ? [] : localValues.length ? localValues : tableValues;
    const answer = answerValues[0] ?? null;
    const answerRow = local
      ? block.find((r) => new RegExp(localAnswer.source, 'iu').test(r.text))
      : entries[0]?.row;
    const confidence = Math.min(...block.map((r) => r.confidence ?? 100));
    const importWarnings =
      confidence < 65
        ? [
            t(
              'Chữ OCR trong câu này khó đọc; cần đối chiếu bản gốc. Điểm OCR không phải độ đúng của đáp án.',
            ),
          ]
        : [];
    if (start.number.startsWith('auto-'))
      importWarnings.push(
        t(
          'Câu không đánh số: ghép theo vị trí nội dung và nhóm lựa chọn. Hãy đối chiếu phạm vi câu.',
        ),
      );
    const uncertainAnswer = answerRow?.confidence !== undefined && answerRow.confidence < 65;
    if (uncertainAnswer)
      importWarnings.push(t('Đáp án nằm trong vùng OCR khó đọc; app để trống để tránh gán sai.'));
    const duplicates =
      new Set(options.map((o) => o.replace(/\s+/g, ' ').toLocaleLowerCase())).size !==
      options.length;
    if (duplicates) duplicateOptions.push(start.number);
    const explanation = conflict
      ? t('Các đáp án trong tài liệu không thống nhất. Hãy đối chiếu và chọn đáp án.')
      : explanationAt >= 0
        ? body
            .slice(explanationAt)
            .replace(/^\s*(?:giải\s*thích|lời\s*giải|explanation|解説)\s*[:：]\s*/iu, '')
            .trim()
        : answer === null
          ? t('Chưa có đáp án gốc. Hãy chọn đáp án sau khi kiểm tra tài liệu.')
          : t('Đáp án được lấy từ tài liệu gốc; hãy kiểm tra lại trước khi học.');
    const question: OfflineQuestion = {
      id: randomUUID(),
      text: stem.slice(0, 5000),
      context: start.context.slice(0, 2000),
      options: options.map((o) => o.slice(0, 2000)),
      answerIndex: uncertainAnswer ? null : answer,
      answerIndexes: !uncertainAnswer && answerValues.length > 1 ? answerValues : undefined,
      selectionMode: answerValues.length > 1 || expectedAnswers(stem) ? 'multiple' : 'single',
      importWarnings,
      answerEvidence:
        answer !== null && answerRow
          ? {
              kind: local ? 'inline' : 'table',
              label: answerRow.label.slice(0, 200),
              text: answerRow.text.slice(0, 500),
            }
          : undefined,
      explanation: explanation.slice(0, 8000),
      sourceLabel: [...new Set(block.map((r) => r.label))].join(' / ').slice(0, 200),
      sourceQuote: block
        .map((r) => r.text)
        .join('\n')
        .slice(0, 8000),
      needsReview: true,
    };
    questions.push(question);
    origins.push({ number: start.number, question, local: !!local, scope: start.scope });
  }
  for (const origin of origins) {
    const sameNumber = origins.filter((o) => o.number === origin.number);
    if (origin.local || sameNumber.length <= 1) continue;
    const entries = answerTable.get(origin.number) ?? [];
    const distinctScopes = new Set(sameNumber.map((o) => o.scope)).size === sameNumber.length;
    const scopedEntries = entries.filter((e) => e.row.scope === origin.scope);
    const eachHasOwnKey = sameNumber.every((o) => entries.some((e) => e.row.scope === o.scope));
    const signatures = new Map(scopedEntries.map((e) => [e.values.join(','), e.values]));
    const values = signatures.size === 1 ? [...signatures.values()][0] : [];
    if (
      distinctScopes &&
      eachHasOwnKey &&
      signatures.size === 1 &&
      values.every((value) => value < origin.question.options.length) &&
      scopedEntries.every((e) => (e.row.confidence ?? 100) >= 65)
    ) {
      origin.question.answerIndex = values[0];
      origin.question.answerIndexes = values.length > 1 ? values : undefined;
      origin.question.selectionMode =
        values.length > 1 ? 'multiple' : origin.question.selectionMode;
      origin.question.answerEvidence = {
        kind: 'table',
        label: scopedEntries[0].row.label.slice(0, 200),
        text: scopedEntries[0].row.text.slice(0, 500),
      };
      origin.question.explanation = t('Đáp án từ bảng đáp án của cùng phần trong tài liệu.');
    } else {
      origin.question.answerIndex = null;
      origin.question.answerIndexes = undefined;
      origin.question.answerEvidence = undefined;
      origin.question.explanation = t(
        'Số câu bị lặp giữa các phần; không tự gán từ bảng đáp án. Hãy đối chiếu và chọn đáp án.',
      );
    }
  }
  const counts = new Map<number, number>();
  for (const q of questions) counts.set(q.options.length, (counts.get(q.options.length) ?? 0) + 1);
  if (counts.size > 1) {
    const usual = [...counts].sort(
      (a, b) => b[1] - a[1] || Math.abs(a[0] - 4) - Math.abs(b[0] - 4),
    )[0][0];
    for (const q of questions)
      if (q.options.length !== usual)
        q.importWarnings?.push(
          t(
            'Câu có {0} lựa chọn, khác mức phổ biến {1} lựa chọn trong đề. Kiểm tra có lựa chọn bị mất khi đọc hay không.',
            q.options.length,
            usual,
          ),
        );
  }
  const intro = ascii(
    document.fileName +
      '\n' +
      rows
        .slice(0, 8)
        .map((r) => r.text)
        .join('\n'),
  );
  const count = intro.match(
    /(?:số\s*lượng\s*[:：]?\s*|tổng\s*(?:số\s*)?)(\d{1,3})\s*câu|(?:\(|全\s*)(\d{1,3})\s*(?:câu|問)/iu,
  );
  const expected = count ? Number(count[1] || count[2]) : null;
  const warnings = [
    t(
      'Đã nhận {0} câu.{1}',
      Math.min(questions.length, 500),
      skipped.length ? t(' Bỏ qua {0} câu chưa tách đầy đủ.', skipped.length) : '',
    ),
  ];
  if (expected && expected !== questions.length)
    warnings.push(
      t(
        'Tài liệu ghi {0} câu nhưng mới nhận được {1} câu. Hãy kiểm tra phần còn thiếu.',
        expected,
        questions.length,
      ),
    );
  if (duplicateOptions.length)
    warnings.push(
      t(
        'Câu {0} có lựa chọn trùng nhau trong bản gốc. App giữ nguyên; hãy kiểm tra trước khi lưu.',
        duplicateOptions.join(', '),
      ),
    );
  if (questions.length > 500)
    warnings.push(t('Chỉ lấy 500 câu đầu. Hãy chia tài liệu nếu muốn nhập thêm.'));
  if (!questions.length)
    warnings.push(
      t(
        'Đã đọc được văn bản nhưng chưa nhận ra cấu trúc câu hỏi và các lựa chọn. Bạn có thể dùng AI để xử lý bố cục khác hoặc xem văn bản đã đọc nếu tài liệu bị lỗi OCR.',
      ),
    );
  return {
    questions: questions.slice(0, 500),
    warnings,
    report: { detected: starts.length, skipped, expected, duplicateOptions },
  };
}

function extractStructured(document: DocumentData): OfflineImport {
  const frames = document.units.filter((u) => u.frame);
  if (!frames.length) return extractClassic(document);
  const native = extractClassic({ ...document, units: document.units.filter((u) => !u.frame) });
  const questions: OfflineQuestion[] = [...native.questions];
  const unresolved: NonNullable<OfflineImport['report']['unresolvedFrames']> = [];
  const skipped = [...native.report.skipped];
  let detected = native.report.detected,
    joined = 0;
  const same = (a: number[], b: number[]) => a.join(',') === b.join(',');
  for (const unit of frames) {
    const frame = unit.frame!;
    if (frame.joined) joined++;
    // Recover a dropped dot only when all line-start labels form A,B,… in order.
    // Do not treat arbitrary prose beginning with A as an option.
    const lineLabels = [...unit.text.matchAll(/^([A-H])(?:[.):：]|\s)(?:\s*\S.*)$/gm)];
    const repair =
      lineLabels.length >= 2 &&
      lineLabels.length <= 8 &&
      lineLabels.every((m, i) => m[1].charCodeAt(0) - 65 === i);
    const text = repair ? unit.text.replace(/^([A-H])\s+(\S.*)$/gm, '$1. $2') : unit.text;
    const parsed = extractClassic({
      ...document,
      fileName: 'frame',
      units: [{ label: unit.label, text, confidence: unit.confidence }],
    });
    let found = parsed.questions;
    if (!found.length && frame.assetIds.length) {
      const all = markers(unit.text),
        labels = all.filter((m) => m.family === 'letter');
      if (labels.length >= 2 && labels.length <= 8 && labels.every((m, i) => m.value === i)) {
        found = [
          {
            id: randomUUID(),
            text: unit.text.slice(0, labels[0].index).trim() || t('Xem ảnh câu hỏi gốc.'),
            options: labels.map((_, i) => t('Lựa chọn {0}', String.fromCharCode(65 + i))),
            answerIndex: null,
            explanation: t('Đối chiếu ảnh gốc và đáp án bên dưới.'),
            sourceLabel: frame.label,
            sourceQuote: unit.text.slice(0, 8000),
            needsReview: true,
            showSourceImage: true,
            importWarnings: [
              t('Lựa chọn dạng ảnh/chữ chưa đọc đủ. Các nút tương ứng với nhãn trong ảnh gốc.'),
            ],
          },
        ];
      }
    }
    if (!found.length) {
      unresolved.push({
        id: frame.id,
        label: frame.label,
        assetIds: frame.assetIds,
        text: unit.text,
        reason: t(
          'Chưa tách được câu/lựa chọn trong khung này; có thể là tiêu đề, quảng cáo hoặc câu cần nhập tay.',
        ),
      });
      continue;
    }
    detected += Math.max(found.length, parsed.report.detected);
    for (const q of found) {
      q.sourceAssetIds = frame.assetIds;
      q.importWarnings = [
        ...(q.importWarnings ?? []).filter((w) => !w.startsWith(t('Câu không đánh số:'))),
        ...frame.warnings,
      ];
      if (text !== unit.text)
        q.importWarnings.push(t('Đã khôi phục nhãn lựa chọn thiếu dấu; hãy đối chiếu ảnh gốc.'));
      q.sourceLabel = frame.label;
      q.sourceQuote = (q.sourceQuote + '\n' + frame.caption).trim().slice(0, 8000);
      const lines = frame.caption
        .split(/\r?\n/)
        .map((t) => t.trim())
        .filter(Boolean);
      const first = lines[0] ?? '';
      let captionAnswers = parseAnswerSymbols(first, q.options.length);
      const named = first.match(localAnswer);
      if (!captionAnswers && named) captionAnswers = parseAnswerSymbols(named[1], q.options.length);
      if (!captionAnswers && /^(?:true|false)$/i.test(first)) {
        const index = q.options.findIndex((o) => o.trim().toLowerCase() === first.toLowerCase());
        if (index >= 0) captionAnswers = [index];
      }
      if (captionAnswers && found.length === 1) {
        const existing = correctAnswers(q);
        if (existing.length && !same(existing, captionAnswers)) {
          q.answerIndex = null;
          q.answerIndexes = undefined;
          q.proposedAnswerIndexes = undefined;
          q.importWarnings.push(
            t('Đáp án trong ảnh và dòng chú thích bên ngoài không thống nhất. Hãy đối chiếu.'),
          );
        } else {
          q.answerIndex = captionAnswers[0];
          q.answerIndexes = captionAnswers.length > 1 ? captionAnswers : undefined;
          q.answerEvidence = {
            kind: 'inline',
            label: frame.captionLabel || frame.label,
            text: lines.slice(0, 3).join('\n').slice(0, 500),
          };
          q.explanation =
            lines.slice(1).join('\n').slice(0, 8000) ||
            t('Đáp án được ghép từ dòng chữ ngay sau khung câu hỏi.');
        }
      } else if (captionAnswers && found.length > 1) {
        q.importWarnings.push(t('Một ảnh có nhiều câu; chưa tự gán dòng đáp án rời cho từng câu.'));
      } else if (!correctAnswers(q).length && first) {
        const prefix = first
          .split(/[（(:：]/)[0]
          .trim()
          .replace(/[.!]$/, '');
        const normalize = (s: string) =>
          s.normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();
        const matches = q.options
          .map((o, i) => (normalize(o) === normalize(prefix) ? i : -1))
          .filter((i) => i >= 0);
        if (matches.length === 1) {
          q.proposedAnswerIndexes = matches;
          q.importWarnings.push(
            t('Đầu lời giải trùng nội dung một lựa chọn. Đây là gợi ý cần xác nhận, chưa tự chấm.'),
          );
        }
        q.explanation = frame.caption.slice(0, 8000);
      }
      const count = expectedAnswers(q.text);
      if (count && correctAnswers(q).length && correctAnswers(q).length !== count) {
        q.proposedAnswerIndexes = correctAnswers(q);
        q.answerIndex = null;
        q.answerIndexes = undefined;
        q.importWarnings.push(
          t('Câu yêu cầu {0} đáp án nhưng nguồn đọc được chưa khớp số lượng. Hãy kiểm tra.', count),
        );
      }
      q.selectionMode =
        count || correctAnswers(q).length > 1 ? 'multiple' : (q.selectionMode ?? 'single');
      questions.push(q);
    }
  }
  const duplicateOptions = questions.flatMap((q, i) =>
    new Set(q.options.map((o) => o.trim())).size !== q.options.length ? [String(i + 1)] : [],
  );
  const positions = new Map(
    document.units.flatMap((u, i) => [[u.frame?.label ?? u.label, i] as const]),
  );
  questions.sort(
    (a, b) =>
      (positions.get(a.sourceLabel.split(' / ')[0]) ?? 0) -
      (positions.get(b.sourceLabel.split(' / ')[0]) ?? 0),
  );
  return {
    questions: questions.slice(0, 500),
    warnings: [
      t(
        'Đã nhận {0} câu từ {1} khung ảnh và phần chữ.',
        Math.min(questions.length, 500),
        frames.length,
      ),
      ...(unresolved.length
        ? [
            t(
              '{0} khung chưa xác định là câu hỏi; xem ảnh gốc để xác nhận bỏ qua hoặc nhập tay.',
              unresolved.length,
            ),
          ]
        : []),
      ...(joined
        ? [t('Đã nối {0} khung qua trang. Các câu này được đánh dấu để đối chiếu.', joined)]
        : []),
    ],
    report: {
      detected,
      skipped,
      expected: native.report.expected,
      duplicateOptions,
      unresolvedFrames: unresolved,
      joinedFrames: joined,
    },
  };
}

export function extractOffline(document: DocumentData): OfflineImport {
  const result = extractStructured(document);
  if (document.units.some((u) => u.frame)) {
    const global = extractClassic({
      ...document,
      units: document.units.map((u) => ({
        ...u,
        text: [u.text, u.frame?.caption].filter(Boolean).join('\n'),
      })),
    });
    const signature = (q: OfflineQuestion) =>
      JSON.stringify([q.text, ...q.options].map((s) => s.replace(/\s+/g, ' ').trim()));
    for (const q of result.questions) {
      const matches = global.questions.filter(
        (g) =>
          signature(g) === signature(q) &&
          g.answerEvidence?.kind === 'table' &&
          g.answerIndex !== null,
      );
      if (matches.length !== 1) continue;
      const other = matches[0];
      if (q.answerIndex === null) {
        q.answerIndex = other.answerIndex;
        q.answerIndexes = other.answerIndexes;
        q.selectionMode = other.selectionMode;
        q.answerEvidence = other.answerEvidence;
        q.explanation = other.explanation;
      } else if (correctAnswers(q).join(',') !== correctAnswers(other).join(',')) {
        q.answerIndex = null;
        q.answerIndexes = undefined;
        q.answerEvidence = undefined;
        q.importWarnings = [
          ...(q.importWarnings ?? []),
          t('Đáp án sau câu và bảng cuối tài liệu không khớp.'),
        ].slice(0, 8);
      }
    }
  }
  return applyFormatting(document, result);
}

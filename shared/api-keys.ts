import { t } from './i18n.js';
// Parse only the text explicitly pasted by the user. Never include raw keys in errors or logs.
export const MAX_KEY_INPUT = 65_536;
export const MAX_KEYS = 50;

export function parseApiKeys(input: string) {
  const entries = input.split(/[\s,;\[\]"'“”‘’]+/u).filter(Boolean);
  const unique = new Set<string>();
  const invalidPositions: number[] = [];
  let duplicates = 0;
  entries.forEach((entry, index) => {
    // Google currently issues both standard (AIza) and authorization (AQ.) keys.
    // Format checks are deliberately broad; only Google can verify a key's access/quota.
    if (!/^(?:AIza[A-Za-z0-9_-]{20,508}|AQ\.[A-Za-z0-9._-]{20,509})$/.test(entry)) {
      invalidPositions.push(index + 1);
    } else if (unique.has(entry)) {
      duplicates++;
    } else {
      unique.add(entry);
    }
  });
  return { keys: [...unique], total: entries.length, duplicates, invalidPositions };
}

export function prepareKeyImport(input: string, existing: readonly string[]) {
  if (input.length > MAX_KEY_INPUT)
    throw new Error(t('Danh sách quá dài. Hãy dán tối đa 50 khóa mỗi lần.'));
  const parsed = parseApiKeys(input);
  if (parsed.invalidPositions.length)
    throw new Error(
      t(
        'Có {0} mục chưa đúng định dạng ở vị trí {1}. Nhận khóa AIza hoặc AQ., ngăn cách bằng dấu phẩy hay xuống dòng. Chưa có khóa nào được lưu.',
        parsed.invalidPositions.length,
        parsed.invalidPositions.slice(0, 6).join(', '),
      ),
    );
  if (!parsed.keys.length)
    throw new Error(t('Dán ít nhất một khóa API Gemini. Có thể dán cả danh sách [key1,key2,…].'));
  const saved = new Set(existing);
  const keys = parsed.keys.filter((key) => !saved.has(key));
  if (saved.size + keys.length > MAX_KEYS)
    throw new Error(
      t(
        'Đã lưu {0} khóa; chỉ có thể thêm {1} khóa mới. Tối đa {2} khóa, không tính khóa trùng.',
        saved.size,
        MAX_KEYS - saved.size,
        MAX_KEYS,
      ),
    );
  return { keys, duplicates: parsed.duplicates + parsed.keys.length - keys.length };
}

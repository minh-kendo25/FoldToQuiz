import english from './en.json' with { type: 'json' };

export type Language = 'vi' | 'en';
let language: Language = 'vi';

export function setLanguage(value: Language) {
  language = value;
  if (typeof document !== 'undefined') document.documentElement.lang = value;
}

export function currentLanguage() {
  return language;
}

export function locale() {
  return language === 'en' ? 'en-US' : 'vi-VN';
}

// Only interface literals are translation keys. Documents and user input stay untouched.
export function t(key: keyof typeof english, ...values: unknown[]): string {
  const message = language === 'en' ? english[key] : key;
  return message.replace(/\{(\d+)\}/g, (_, index) => String(values[Number(index)]));
}

const singular = {
  'câu hỏi': 'question',
  câu: 'question',
  phần: 'section',
  khóa: 'key',
  'Thêm {0} khóa': 'Add 1 key',
} as const;

export function quantity(key: keyof typeof singular, count: number) {
  return language === 'en' && count === 1 ? singular[key] : t(key, count);
}

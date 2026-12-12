import { z } from 'zod';

export const questionSchema = z
  .object({
    id: z.string().min(1).max(100),
    text: z.string().trim().min(1).max(5000),
    context: z.string().max(2000).optional(),
    options: z.array(z.string().trim().min(1).max(2000)).min(2).max(8),
    answerIndex: z.number().int().min(0).max(7),
    answerIndexes: z.array(z.number().int().min(0).max(7)).min(1).max(8).optional(),
    selectionMode: z.enum(['single', 'multiple']).optional(),
    proposedAnswerIndexes: z.array(z.number().int().min(0).max(7)).min(1).max(8).optional(),
    showSourceImage: z.boolean().optional(),
    sourceAssetIds: z
      .array(z.string().regex(/^[a-f0-9]{64}$/))
      .max(12)
      .optional(),
    explanation: z.string().max(8000),
    sourceLabel: z.string().max(200),
    sourceQuote: z.string().max(8000),
    needsReview: z.boolean(),
    importWarnings: z.array(z.string().max(400)).max(8).optional(),
    answerEvidence: z
      .object({
        kind: z.enum(['inline', 'table', 'format']),
        label: z.string().max(200),
        text: z.string().max(500),
      })
      .optional(),
  })
  .refine(
    (q) =>
      q.answerIndex < q.options.length &&
      (!q.answerIndexes ||
        (q.answerIndexes[0] === q.answerIndex &&
          new Set(q.answerIndexes).size === q.answerIndexes.length &&
          q.answerIndexes.every((i) => i < q.options.length))),
    {
      message: 'Đáp án nằm ngoài số lựa chọn của câu hỏi.',
      path: ['answerIndex'],
    },
  )
  .refine(
    (q) =>
      !(q.selectionMode === 'single' && (q.answerIndexes?.length ?? 0) > 1) &&
      (!q.proposedAnswerIndexes || q.proposedAnswerIndexes.every((i) => i < q.options.length)),
    { message: 'Kiểu câu hoặc đáp án gợi ý không khớp lựa chọn.' },
  );
export type Question = z.infer<typeof questionSchema>;
export type OfflineQuestion = Omit<Question, 'answerIndex'> & { answerIndex: number | null };
export type OfflineImport = {
  questions: OfflineQuestion[];
  warnings: string[];
  report: {
    detected: number;
    skipped: { number: string; reason: string }[];
    expected: number | null;
    duplicateOptions: string[];
    unresolvedFrames?: {
      id: string;
      label: string;
      assetIds: string[];
      text: string;
      reason: string;
    }[];
    joinedFrames?: number;
  };
};
export const sessionSchema = z.object({
  mode: z.enum(['practice', 'exam', 'wrong']),
  questionIds: z.array(z.string()).max(500),
  answers: z.record(
    z.string(),
    z.union([
      z.number().int().min(0).max(7),
      z.array(z.number().int().min(0).max(7)).min(1).max(8),
    ]),
  ),
  drafts: z.record(z.string(), z.array(z.number().int().min(0).max(7)).max(8)).optional(),
  index: z.number().int().min(0),
  submitted: z.boolean(),
});
export type StudySession = z.infer<typeof sessionSchema>;
export const deckSchema = z
  .object({
    id: z.string().min(1).max(100),
    title: z.string().trim().min(1).max(160),
    createdAt: z.string(),
    fileName: z.string().max(255),
    questions: z.array(questionSchema).min(1).max(500),
    assets: z
      .record(
        z.string().regex(/^[a-f0-9]{64}$/),
        z.object({
          id: z.string().regex(/^[a-f0-9]{64}$/),
          width: z.number().int().min(1).max(4096),
          height: z.number().int().min(1).max(4096),
          kind: z.enum(['question', 'evidence']),
          label: z.string().max(200),
        }),
      )
      .optional(),
    results: z.record(
      z.string(),
      z.object({
        correct: z.boolean(),
        attempts: z.number().int().min(1),
        lastAnswer: z.number().int().min(-1).max(7),
        lastAnswers: z.array(z.number().int().min(0).max(7)).max(8).optional(),
      }),
    ),
    session: sessionSchema.nullable(),
    isDemo: z.boolean().default(false),
  })
  .refine(
    (d) =>
      Object.entries(d.assets ?? {}).every(([id, meta]) => id === meta.id) &&
      d.questions.every((q) => (q.sourceAssetIds ?? []).every((id) => !!d.assets?.[id])),
    { message: 'Thiếu hoặc sai tham chiếu ảnh nguồn.' },
  );
export type Deck = z.infer<typeof deckSchema>;
export const languageSchema = z.enum(['vi', 'en']);
export const settingsSchema = z.object({
  language: languageSchema.optional(),
  model: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9._-]{1,100}$/)
    .default('gemini-flash-latest'),
});
export type Settings = z.infer<typeof settingsSchema>;
export type KeyInfo = {
  id: string;
  label: string;
  project: string;
  status: 'ready' | 'cooldown' | 'invalid';
  until?: number;
  message?: string;
};
export type SourceAsset = {
  id: string;
  width: number;
  height: number;
  kind: 'question' | 'evidence';
  label: string;
};
export type SourceFrame = {
  id: string;
  label: string;
  assetIds: string[];
  caption: string;
  captionLabel: string;
  joined?: boolean;
  warnings: string[];
};
export type Emphasis = { text: string; kind: 'red' | 'bold' };
export type SourceUnit = {
  label: string;
  text: string;
  confidence?: number;
  frame?: SourceFrame;
  emphasis?: Emphasis[];
};
export type DocumentData = {
  id: string;
  fileName: string;
  units: SourceUnit[];
  characters: number;
  warnings: string[];
  assets?: Record<string, SourceAsset>;
};
export const generationOptionsSchema = z.object({
  title: z.string().trim().min(1).max(160),
  count: z.number().int().min(4).max(100),
  difficulty: z.enum(['mixed', 'easy', 'medium', 'hard']),
  mode: z.enum(['generate', 'extract']),
});
export type GenerationOptions = z.infer<typeof generationOptionsSchema>;
export type Job = {
  language?: 'vi' | 'en';
  id: string;
  document: DocumentData;
  options: GenerationOptions;
  chunks: SourceUnit[][];
  counts: number[];
  next: number;
  questions: Question[];
  status: 'running' | 'paused' | 'done';
  message: string;
  deckId?: string;
};
export type AppState = { decks: Deck[]; settings: Settings; keys: KeyInfo[]; job: Job | null };
export type Progress = { jobId: string; completed: number; total: number; message: string };
export type UpdateState =
  | { status: 'manual' | 'idle' | 'checking' | 'current' }
  | { status: 'error'; message: string }
  | { status: 'available'; version: string; size: number; startup?: boolean }
  | { status: 'downloading'; version: string; percent: number }
  | { status: 'ready' | 'installing'; version: string };

export interface DesktopAPI {
  asset(id: string): Promise<string | null>;
  openAiStudio(): Promise<void>;
  openGeminiQuota(): Promise<void>;
  openLatestRelease(): Promise<void>;
  updateState(): Promise<UpdateState>;
  onUpdate(listener: (state: UpdateState) => void): () => void;
  checkUpdate(): Promise<void>;
  downloadUpdate(): Promise<void>;
  installUpdate(): Promise<void>;
  pasteApiKeys(): Promise<string>;
  state(): Promise<AppState>;
  chooseDocument(): Promise<DocumentData | null>;
  cancelDocument(): Promise<void>;
  editSource(input: { documentId: string; index: number; text: string }): Promise<DocumentData>;
  onDocumentProgress(callback: (message: string) => void): () => void;
  extractOffline(documentId: string): Promise<OfflineImport>;
  saveOffline(input: {
    documentId: string;
    title: string;
    questions: Question[];
  }): Promise<{ state: AppState; deckId: string }>;
  importDropped(file: File): Promise<DocumentData>;
  addKeys(input: {
    text: string;
    project: string;
  }): Promise<{ state: AppState; added: number; duplicates: number }>;
  removeKey(id: string): Promise<AppState>;
  checkKey(id: string): Promise<{ message: string; models: string[] }>;
  saveLanguage(language: 'vi' | 'en'): Promise<void>;
  saveSettings(settings: Settings): Promise<AppState>;
  generate(input: { documentId: string; options: GenerationOptions }): Promise<void>;
  resumeJob(): Promise<void>;
  pauseJob(): Promise<void>;
  discardJob(): Promise<AppState>;
  saveDeck(deck: Deck): Promise<AppState>;
  deleteDeck(id: string): Promise<AppState>;
  demo(): Promise<AppState>;
  exportDeck(id: string): Promise<boolean>;
  importDeck(): Promise<AppState | null>;
  onProgress(callback: (progress: Progress) => void): () => void;
}
declare global {
  interface Window {
    note2quiz: DesktopAPI;
  }
}

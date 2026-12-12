import { t, setLanguage, currentLanguage } from '../shared/i18n.js';
import { aiSources } from '../shared/request-plan.js';
import { app, BrowserWindow, dialog, ipcMain, Menu, safeStorage, shell, clipboard } from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { readFile, writeFile, stat } from 'node:fs/promises';
import { z } from 'zod';
import {
  deckSchema,
  generationOptionsSchema,
  settingsSchema,
  languageSchema,
  questionSchema,
  type DocumentData,
  type Job,
} from '../shared/model.js';
import { Store } from './store.js';
import { Gemini } from './gemini.js';
import { parseDocument } from './parsers.js';
import { allocateChunks, demoDeck, splitSources, validateGenerated } from './quiz.js';
import { MAX_KEY_INPUT, prepareKeyImport } from '../shared/api-keys.js';
import { extractOffline } from './offline-quiz.js';
import { MediaStore } from './media.js';
import { Updates } from './updates.js';
import { publicKey } from './update-public-key.json';

const here = path.dirname(fileURLToPath(import.meta.url));
// An explicit data directory also allows packaged desktop tests to stay isolated.
const profile =
  process.env.NOTE2QUIZ_DATA_DIR || (!app.isPackaged && process.env.NOTE2QUIZ_TEST_PROFILE);
app.setName('FoldToQuiz');
// Keep the profile used by previous versions, including its single-instance lock.
app.setPath(
  'userData',
  profile ? path.resolve(profile) : path.join(app.getPath('appData'), 'Note2Quiz'),
);
let window: BrowserWindow;
let store: Store;
let media: MediaStore;
let gemini: Gemini;
let controller: AbortController | null = null;
let activeRun: Promise<void> | null = null;
const documents = new Map<string, DocumentData>();
const idSchema = z.string().min(1).max(100);
let documentController: AbortController | null = null;
async function readDocument(file: string) {
  if (documentController)
    throw new Error(t('Đang đọc một tài liệu khác. Hãy đợi hoặc dừng đọc trước.'));
  documentController = new AbortController();
  try {
    const doc = await parseDocument(file, {
      signal: documentController.signal,
      onAsset: (asset, data) => media.put(asset, data),
      onProgress: (message) => {
        if (!window.isDestroyed()) window.webContents.send('document:progress', message);
      },
    });
    documents.clear();
    documents.set(doc.id, doc);
    return doc;
  } catch (error) {
    if (documentController.signal.aborted) throw new Error(t('Đã dừng đọc tài liệu.'));
    const failure = error as NodeJS.ErrnoException;
    if (failure.code === 'ENOENT') {
      if (failure.path?.includes('app.asar.unpacked'))
        throw new Error(
          t(
            'Một thành phần của ứng dụng đang bị thiếu. Hãy dùng bản FoldToQuiz mới nhất và đóng các bản portable cũ trước khi mở lại.',
          ),
        );
      throw new Error(t('Không tìm thấy tài liệu tại vị trí đã chọn. Hãy chọn lại file.'));
    }
    throw error;
  } finally {
    documentController = null;
    if (!window.isDestroyed()) window.webContents.send('document:progress', '');
  }
}
async function decryptKey(encrypted: string) {
  try {
    const decrypted = await safeStorage.decryptStringAsync(Buffer.from(encrypted, 'base64'));
    if (decrypted.shouldReEncrypt) {
      const key = store.data.keys.find((k) => k.encrypted === encrypted);
      if (key) {
        key.encrypted = (await safeStorage.encryptStringAsync(decrypted.result)).toString('base64');
        await store.save();
      }
    }
    return decrypted.result;
  } catch {
    throw new Error(
      t('Không giải mã được key trên tài khoản Windows này. Hãy xóa và thêm lại key.'),
    );
  }
}
function notify(job: Job) {
  if (!window.isDestroyed())
    window.webContents.send('job:progress', {
      jobId: job.id,
      completed: job.next,
      total: job.chunks.length,
      message: job.message,
    });
}
async function runJob() {
  const job = store.data.job;
  if (!job || job.status === 'done') throw new Error(t('Không có phiên tạo đề để tiếp tục.'));
  controller = new AbortController();
  const signal = controller.signal;
  job.status = 'running';
  await store.save();
  notify(job);
  try {
    while (job.next < job.chunks.length) {
      signal.throwIfAborted();
      const units = job.chunks[job.next];
      const images: { label: string; data: string }[] = [];
      let imageBytes = 0;
      const usedImages = new Set<string>();
      for (const unit of units)
        for (const id of unit.frame?.assetIds ?? []) {
          if (usedImages.has(id)) continue;
          usedImages.add(id);
          const data = await media.get(id);
          if (!data) throw Error(t('Thiếu ảnh nguồn; chọn lại tài liệu trước khi nhận dạng AI.'));
          imageBytes += Math.ceil(data.length * 0.75);
          if (imageBytes > 6_000_000)
            throw Error(
              t('Ảnh cho một lượt vượt 6 MB. Hãy chia tài liệu nhỏ hơn trước khi dùng AI.'),
            );
          images.push({ label: unit.label, data });
        }
      const value = await gemini.generate(
        store.data.settings.model,
        units,
        job.counts[job.next],
        { ...job.options, language: job.language ?? 'vi' },
        signal,
        (message) => {
          job.message = message;
          notify(job);
        },
        job.questions.map((q) => q.text),
        images,
      );
      signal.throwIfAborted();
      const questions = validateGenerated(value, units, job.counts[job.next]);
      const seen = new Set(job.questions.map((q) => q.text.trim().toLocaleLowerCase()));
      job.questions.push(...questions.filter((q) => !seen.has(q.text.trim().toLocaleLowerCase())));
      job.next++;
      await store.save();
      notify(job);
    }
    signal.throwIfAborted();
    const deck = deckSchema.parse({
      id: randomUUID(),
      title: job.options.title,
      createdAt: new Date().toISOString(),
      fileName: job.document.fileName,
      questions: job.questions,
      assets: Object.fromEntries(
        [...new Set(job.questions.flatMap((q) => q.sourceAssetIds ?? []))].map((id) => [
          id,
          job.document.assets![id],
        ]),
      ),
      results: {},
      session: null,
    });
    store.data.decks.unshift(deck);
    job.status = 'done';
    job.deckId = deck.id;
    job.message = t(
      'Đã tạo {0} câu hỏi. Hãy kiểm tra đáp án trước khi học.',
      deck.questions.length,
    );
    await store.save();
    notify(job);
  } catch (error) {
    job.status = 'paused';
    job.message = signal.aborted
      ? t('Đã tạm dừng. Các phần hoàn thành được lưu lại.')
      : error instanceof z.ZodError
        ? t('Câu hỏi AI chưa đúng định dạng. Bấm Tiếp tục để thử lại phần này.')
        : error instanceof Error
          ? error.message
          : t('Chưa tạo được câu hỏi. Hãy thử lại.');
    await store.save();
    notify(job);
  } finally {
    controller = null;
  }
}
function launchJob() {
  if (activeRun) throw new Error(t('Đang có một phiên tạo đề chạy.'));
  if (!store.data.job || store.data.job.status === 'done')
    throw new Error(t('Không có phiên tạo đề để tiếp tục.'));
  activeRun = runJob().finally(() => {
    activeRun = null;
  });
  void activeRun.catch(() => {
    dialog.showErrorBox(
      t('Không lưu được tiến độ'),
      t('Kiểm tra dung lượng ổ đĩa và quyền ghi dữ liệu của ứng dụng.'),
    );
  });
}
function register(updates: Updates) {
  function handle(channel: string, handler: (arg: any) => unknown) {
    ipcMain.handle(channel, async (event, arg) => {
      if (
        event.sender.id !== window.webContents.id ||
        event.senderFrame !== window.webContents.mainFrame
      )
        throw new Error(t('Yêu cầu không hợp lệ.'));
      if (updates.state.status === 'installing' && channel !== 'update:state')
        throw new Error(t('Đang cài bản cập nhật.'));
      return handler(arg);
    });
  }
  handle('state', () => store.state());
  handle('update:state', () => updates.state);
  handle('update:check', () => updates.check());
  handle('update:download', () => updates.download());
  handle('update:install', () => {
    if (activeRun || documentController)
      throw new Error(t('Hãy đợi đọc xong tài liệu hoặc tạm dừng tạo đề trước khi cập nhật.'));
    return updates.install(() => store.save());
  });
  handle('asset:get', async (input) => {
    const id = z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .parse(input);
    const known =
      store.data.decks.some((d) => d.assets?.[id]) ||
      [...documents.values()].some((d) => d.assets?.[id]) ||
      !!store.data.job?.document.assets?.[id];
    return known ? media.get(id) : null;
  });
  handle('settings:ai-studio', () => shell.openExternal('https://aistudio.google.com/apikey'));
  handle('settings:gemini-quota', () =>
    shell.openExternal('https://aistudio.google.com/rate-limit'),
  );
  handle('app:latest-release', () =>
    shell.openExternal('https://github.com/minh-kendo25/FoldToQuiz/releases/latest'),
  );
  handle('keys:paste', async () => {
    const text = await clipboard.readText();
    if (text.length > MAX_KEY_INPUT)
      throw new Error(t('Danh sách quá dài. Hãy dán tối đa 50 khóa mỗi lần.'));
    return text;
  });
  handle('document:choose', async () => {
    const result = await dialog.showOpenDialog(window, {
      title: t('Chọn tài liệu ôn tập'),
      properties: ['openFile'],
      filters: [{ name: t('Tài liệu'), extensions: ['pdf', 'docx', 'pptx', 'txt'] }],
    });
    if (result.canceled) return null;
    return readDocument(result.filePaths[0]);
  });
  handle('document:drop', async (input) => {
    const file = z.string().min(1).parse(input);
    return readDocument(file);
  });
  handle('document:cancel', () => {
    documentController?.abort();
  });
  handle('document:edit-source', (input) => {
    const value = z
      .object({
        documentId: idSchema,
        index: z.number().int().min(0).max(20000),
        text: z.string().max(600000),
      })
      .parse(input);
    const doc = documents.get(value.documentId);
    if (!doc || !doc.units[value.index]) throw new Error(t('Chọn lại tài liệu trước.'));
    const units = doc.units.map((u, i) =>
      i === value.index
        ? {
            ...u,
            text: value.text,
            confidence: undefined,
            label:
              u.label.replace(/ · (?:Đã sửa chữ|Edited text)$/, '').slice(0, 180) +
              t(' · Đã sửa chữ'),
          }
        : u,
    );
    const characters = units.reduce(
      (n, u) => n + u.text.length + (u.frame?.caption.length ?? 0),
      0,
    );
    if (characters > 600000) throw new Error(t('Văn bản tối đa 600.000 ký tự.'));
    const updated = { ...doc, units, characters };
    documents.set(doc.id, updated);
    return updated;
  });
  handle('offline:extract', (input) => {
    const doc = documents.get(idSchema.parse(input));
    if (!doc) throw new Error(t('Chọn lại tài liệu trước.'));
    return extractOffline(doc);
  });
  handle('offline:save', async (input) => {
    const value = z
      .object({
        documentId: idSchema,
        title: z.string().trim().min(1).max(160),
        questions: z.array(questionSchema).min(1).max(500),
      })
      .parse(input);
    const doc = documents.get(value.documentId);
    if (!doc) throw new Error(t('Chọn lại tài liệu trước.'));
    const deck = deckSchema.parse({
      id: randomUUID(),
      title: value.title,
      createdAt: new Date().toISOString(),
      fileName: doc.fileName,
      questions: value.questions,
      assets: Object.fromEntries(
        [...new Set(value.questions.flatMap((q) => q.sourceAssetIds ?? []))]
          .filter((id) => doc.assets?.[id])
          .map((id) => [id, doc.assets![id]]),
      ),
      results: {},
      session: null,
    });
    store.data.decks.unshift(deck);
    await store.save();
    return { state: store.state(), deckId: deck.id };
  });
  handle('keys:add', async (input) => {
    if (activeRun) throw new Error(t('Tạm dừng tạo đề trước khi sửa khóa API.'));
    const value = z
      .object({ text: z.string().max(MAX_KEY_INPUT), project: z.string().trim().max(100) })
      .parse(input);
    if (!(await safeStorage.isAsyncEncryptionAvailable()))
      throw new Error(t('Windows chưa cung cấp mã hóa an toàn. Không lưu key dưới dạng văn bản.'));
    const { keys, duplicates } = prepareKeyImport(
      value.text,
      await Promise.all(store.data.keys.map((k) => decryptKey(k.encrypted))),
    );
    const newKeys = [];
    for (const key of keys) {
      const id = randomUUID();
      newKeys.push({
        id,
        label: `Key ${id.slice(0, 4)} · …${key.slice(-4)}`,
        project: value.project,
        status: 'ready' as const,
        encrypted: (await safeStorage.encryptStringAsync(key)).toString('base64'),
      });
    }
    store.data.keys.push(...newKeys);
    await store.save();
    return { state: store.state(), added: keys.length, duplicates };
  });
  handle('keys:remove', async (input) => {
    if (activeRun) throw new Error(t('Tạm dừng tạo đề trước khi xóa key.'));
    const id = idSchema.parse(input);
    store.data.keys = store.data.keys.filter((k) => k.id !== id);
    await store.save();
    return store.state();
  });
  handle('keys:check', async (input) => {
    if (activeRun) throw new Error(t('Tạm dừng tạo đề trước khi kiểm tra key.'));
    const key = store.data.keys.find((k) => k.id === idSchema.parse(input));
    if (!key) throw new Error(t('Không tìm thấy key.'));
    return gemini.check(key);
  });
  handle('settings:language', async (input) => {
    const next = languageSchema.parse(input);
    const previous = store.data.settings.language;
    store.data.settings.language = next;
    try {
      await store.save();
      setLanguage(next);
    } catch (error) {
      store.data.settings.language = previous;
      throw error;
    }
  });
  handle('settings:save', async (input) => {
    if (activeRun) throw new Error(t('Tạm dừng tạo đề trước khi đổi model.'));
    store.data.settings.model = settingsSchema.parse(input).model;
    await store.save();
    return store.state();
  });
  handle('job:start', async (input) => {
    if (activeRun) throw new Error(t('Đang có một phiên tạo đề.'));
    if (store.data.job && store.data.job.status !== 'done')
      throw new Error(t('Tiếp tục hoặc bỏ phiên tạo đề cũ trước khi tạo bộ đề mới.'));
    const value = z.object({ documentId: idSchema, options: generationOptionsSchema }).parse(input);
    const document = documents.get(value.documentId);
    if (!document) throw new Error(t('Chọn lại tài liệu để bắt đầu.'));
    if (!store.data.keys.length) throw new Error(t('Thêm khóa API trong Cài đặt Gemini trước.'));
    const allocation = allocateChunks(
      splitSources(aiSources(document, value.options.mode)),
      value.options.count,
    );
    store.data.job = {
      id: randomUUID(),
      document,
      options: value.options,
      language: currentLanguage(),
      ...allocation,
      next: 0,
      questions: [],
      status: 'paused',
      message: t('Đang chuẩn bị…'),
    };
    await store.save();
    launchJob();
  });
  handle('job:resume', () => launchJob());
  handle('job:pause', async () => {
    controller?.abort();
    await activeRun;
  });
  handle('job:discard', async () => {
    if (activeRun) throw new Error(t('Tạm dừng trước khi bỏ phiên tạo đề.'));
    store.data.job = null;
    await store.save();
    return store.state();
  });
  handle('deck:save', async (input) => {
    const deck = deckSchema.parse(input);
    const i = store.data.decks.findIndex((d) => d.id === deck.id);
    if (i === -1) throw new Error(t('Không tìm thấy bộ đề.'));
    store.data.decks[i] = deck;
    await store.save();
    return store.state();
  });
  handle('deck:delete', async (input) => {
    const id = idSchema.parse(input);
    store.data.decks = store.data.decks.filter((d) => d.id !== id);
    await store.save();
    return store.state();
  });
  handle('deck:demo', async () => {
    if (!store.data.decks.some((d) => d.isDemo)) store.data.decks.unshift(demoDeck());
    await store.save();
    return store.state();
  });
  handle('deck:export', async (input) => {
    const deck = store.data.decks.find((d) => d.id === idSchema.parse(input));
    if (!deck) throw new Error(t('Không tìm thấy bộ đề.'));
    const result = await dialog.showSaveDialog(window, {
      title: t('Xuất bộ đề'),
      defaultPath: deck.title.replace(/[<>:"/\\|?*]/g, '_') + '.n2q.json',
      filters: [{ name: 'FoldToQuiz', extensions: ['json'] }],
    });
    if (result.canceled || !result.filePath) return false;
    await writeFile(
      result.filePath,
      JSON.stringify(
        {
          format: 'note2quiz',
          version: 2,
          media: Object.fromEntries(
            await Promise.all(
              Object.keys(deck.assets ?? {}).map(async (id) => [id, await media.get(id)]),
            ),
          ),
          deck: { ...deck, results: {}, session: null, isDemo: false },
        },
        null,
        2,
      ),
      'utf8',
    );
    return true;
  });
  handle('deck:import', async () => {
    const result = await dialog.showOpenDialog(window, {
      title: t('Nhập bộ đề FoldToQuiz'),
      properties: ['openFile'],
      filters: [{ name: t('Bộ đề FoldToQuiz'), extensions: ['json'] }],
    });
    if (result.canceled) return null;
    if ((await stat(result.filePaths[0])).size > 60 * 1024 * 1024)
      throw new Error(t('Bộ đề nhập tối đa 60 MB, gồm ảnh nguồn.'));
    let deck;
    try {
      const raw = JSON.parse(await readFile(result.filePaths[0], 'utf8'));
      if (raw.format !== 'note2quiz' || ![1, 2].includes(raw.version)) throw new Error();
      deck = deckSchema.parse({
        ...raw.deck,
        id: randomUUID(),
        createdAt: new Date().toISOString(),
        results: {},
        session: null,
        isDemo: false,
      });
      for (const asset of Object.values(deck.assets ?? {})) {
        if (typeof raw.media?.[asset.id] !== 'string')
          throw new Error(t('Thiếu ảnh nguồn trong bộ đề.'));
        await media.import(asset, raw.media[asset.id]);
      }
    } catch {
      throw new Error(t('File không phải bộ đề FoldToQuiz hợp lệ.'));
    }
    store.data.decks.unshift(deck);
    await store.save();
    return store.state();
  });
}
const primaryInstance = app.requestSingleInstanceLock();
if (!primaryInstance) app.quit();
app.on('second-instance', () => {
  if (window) {
    if (window.isMinimized()) window.restore();
    window.show();
    window.focus();
  }
});
app.whenReady().then(async () => {
  if (!primaryInstance) return;
  try {
    store = new Store(app.getPath('userData'));
    await store.load();
    setLanguage(store.data.settings.language ?? 'vi');
    media = new MediaStore(app.getPath('userData'));
    await media
      .prune(
        new Set([
          ...store.data.decks.flatMap((d) => Object.keys(d.assets ?? {})),
          ...Object.keys(store.data.job?.document.assets ?? {}),
        ]),
      )
      .catch(() => {});
    gemini = new Gemini(
      () => store.data.keys,
      decryptKey,
      () => store.save(),
    );
    Menu.setApplicationMenu(null);
    window = new BrowserWindow({
      width: 1240,
      height: 850,
      minWidth: 900,
      minHeight: 680,
      backgroundColor: '#f7f9fc',
      title: 'FoldToQuiz',
      icon: path.join(here, '../dist/icon.png'),
      show: false,
      webPreferences: {
        preload: path.join(here, 'preload.cjs'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    window.webContents.on('will-navigate', (event) => event.preventDefault());
    window.webContents.session.setPermissionRequestHandler((_wc, _permission, callback) =>
      callback(false),
    );
    const installed =
      app.isPackaged &&
      process.platform === 'win32' &&
      !process.env.PORTABLE_EXECUTABLE_FILE &&
      existsSync(path.join(path.dirname(process.execPath), 'Uninstall Note2Quiz.exe'));
    const updater = installed
      ? await import('electron-updater')
          .then(({ default: lib }) => lib.autoUpdater)
          .catch(() => null)
      : null;
    const updates = new Updates(updater, publicKey, (state) => {
      if (!window.isDestroyed()) window.webContents.send('update:changed', state);
    });
    register(updates);
    window.once('ready-to-show', () => window.show());
    if (!app.isPackaged && process.env.VITE_DEV_SERVER_URL)
      await window.loadURL('http://127.0.0.1:5173');
    else await window.loadFile(path.join(here, '../dist/index.html'));
    if (updater && !process.env.NOTE2QUIZ_TEST_PROFILE) {
      const firstCheck = setTimeout(() => void updates.check('startup'), 1500);
      const laterChecks = setInterval(() => void updates.check('background'), 6 * 60 * 60 * 1000);
      window.once('closed', () => {
        clearTimeout(firstCheck);
        clearInterval(laterChecks);
      });
    }
  } catch (error) {
    console.error('Startup failed:', error);
    dialog.showErrorBox(
      t('Không mở được FoldToQuiz'),
      t(
        'Không đọc hoặc ghi được thư viện tại {0}. Dữ liệu chưa bị xóa. Hãy kiểm tra quyền truy cập và file library.json.',
        app.getPath('userData'),
      ),
    );
    app.quit();
  }
});
app.on('before-quit', () => {
  documentController?.abort();
  controller?.abort();
});
app.on('window-all-closed', () => app.quit());

import { app, BrowserWindow, dialog, ipcMain, Menu, safeStorage, shell } from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { readFile, writeFile, stat } from 'node:fs/promises';
import { z } from 'zod';
import {
  deckSchema,
  generationOptionsSchema,
  settingsSchema,
  type DocumentData,
  type Job,
} from '../shared/model.js';
import { Store } from './store.js';
import { Gemini } from './gemini.js';
import { parseDocument } from './parsers.js';
import { allocateChunks, demoDeck, splitSources, validateGenerated } from './quiz.js';

const here = path.dirname(fileURLToPath(import.meta.url));
// An explicit data directory also allows packaged desktop tests to stay isolated.
const profile =
  process.env.NOTE2QUIZ_DATA_DIR || (!app.isPackaged && process.env.NOTE2QUIZ_TEST_PROFILE);
if (profile) app.setPath('userData', path.resolve(profile));
let window: BrowserWindow;
let store: Store;
let gemini: Gemini;
let controller: AbortController | null = null;
let activeRun: Promise<void> | null = null;
const documents = new Map<string, DocumentData>();
const idSchema = z.string().min(1).max(100);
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
    throw new Error('Không giải mã được key trên tài khoản Windows này. Hãy xóa và thêm lại key.');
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
  if (!job || job.status === 'done') throw new Error('Không có phiên tạo đề để tiếp tục.');
  controller = new AbortController();
  const signal = controller.signal;
  job.status = 'running';
  await store.save();
  notify(job);
  try {
    while (job.next < job.chunks.length) {
      signal.throwIfAborted();
      const units = job.chunks[job.next];
      const value = await gemini.generate(
        store.data.settings.model,
        units,
        job.counts[job.next],
        job.options,
        signal,
        (message) => {
          job.message = message;
          notify(job);
        },
        job.questions.map((q) => q.text),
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
      results: {},
      session: null,
    });
    store.data.decks.unshift(deck);
    job.status = 'done';
    job.deckId = deck.id;
    job.message = `Đã tạo ${deck.questions.length} câu hỏi. Hãy kiểm tra đáp án trước khi học.`;
    await store.save();
    notify(job);
  } catch (error) {
    job.status = 'paused';
    job.message = signal.aborted
      ? 'Đã tạm dừng. Các phần hoàn thành được lưu lại.'
      : error instanceof z.ZodError
        ? 'Câu hỏi AI chưa đúng định dạng. Bấm Tiếp tục để thử lại phần này.'
        : error instanceof Error
          ? error.message
          : 'Chưa tạo được câu hỏi. Hãy thử lại.';
    await store.save();
    notify(job);
  } finally {
    controller = null;
  }
}
function launchJob() {
  if (activeRun) throw new Error('Đang có một phiên tạo đề chạy.');
  if (!store.data.job || store.data.job.status === 'done')
    throw new Error('Không có phiên tạo đề để tiếp tục.');
  activeRun = runJob().finally(() => {
    activeRun = null;
  });
  void activeRun.catch(() => {
    dialog.showErrorBox(
      'Không lưu được tiến độ',
      'Kiểm tra dung lượng ổ đĩa và quyền ghi dữ liệu của ứng dụng.',
    );
  });
}
function register() {
  function handle(channel: string, handler: (arg: any) => unknown) {
    ipcMain.handle(channel, async (event, arg) => {
      if (
        event.sender.id !== window.webContents.id ||
        event.senderFrame !== window.webContents.mainFrame
      )
        throw new Error('Yêu cầu không hợp lệ.');
      return handler(arg);
    });
  }
  handle('state', () => store.state());
  handle('settings:ai-studio', () => shell.openExternal('https://aistudio.google.com/apikey'));
  handle('document:choose', async () => {
    const result = await dialog.showOpenDialog(window, {
      title: 'Chọn tài liệu ôn tập',
      properties: ['openFile'],
      filters: [{ name: 'Tài liệu', extensions: ['pdf', 'docx', 'pptx', 'txt'] }],
    });
    if (result.canceled) return null;
    const doc = await parseDocument(result.filePaths[0]);
    documents.clear();
    documents.set(doc.id, doc);
    return doc;
  });
  handle('document:drop', async (input) => {
    const file = z.string().min(1).parse(input);
    const doc = await parseDocument(file);
    documents.clear();
    documents.set(doc.id, doc);
    return doc;
  });
  handle('keys:add', async (input) => {
    if (activeRun) throw new Error('Tạm dừng tạo đề trước khi sửa API key.');
    const value = z
      .object({ text: z.string().max(30000), project: z.string().trim().max(100) })
      .parse(input);
    if (!(await safeStorage.isAsyncEncryptionAvailable()))
      throw new Error('Windows chưa cung cấp mã hóa an toàn. Không lưu key dưới dạng văn bản.');
    const keys = [
      ...new Set(
        value.text
          .split(/\r?\n/)
          .map((k) => k.trim())
          .filter(Boolean),
      ),
    ];
    if (!keys.length || keys.some((k) => !/^AIza[\w-]{25,150}$/.test(k)))
      throw new Error('Dán API key Google hợp lệ, mỗi dòng một key.');
    if (store.data.keys.length + keys.length > 50) throw new Error('Tối đa 50 key.');
    const existing = new Set(
      await Promise.all(store.data.keys.map((k) => decryptKey(k.encrypted))),
    );
    let serial = store.data.keys.length;
    for (const key of keys)
      if (!existing.has(key)) {
        store.data.keys.push({
          id: randomUUID(),
          label: `Key ${++serial} · …${key.slice(-4)}`,
          project: value.project,
          status: 'ready',
          encrypted: (await safeStorage.encryptStringAsync(key)).toString('base64'),
        });
        existing.add(key);
      }
    await store.save();
    return store.state();
  });
  handle('keys:remove', async (input) => {
    if (activeRun) throw new Error('Tạm dừng tạo đề trước khi xóa key.');
    const id = idSchema.parse(input);
    store.data.keys = store.data.keys.filter((k) => k.id !== id);
    await store.save();
    return store.state();
  });
  handle('keys:check', async (input) => {
    if (activeRun) throw new Error('Tạm dừng tạo đề trước khi kiểm tra key.');
    const key = store.data.keys.find((k) => k.id === idSchema.parse(input));
    if (!key) throw new Error('Không tìm thấy key.');
    return gemini.check(key);
  });
  handle('settings:save', async (input) => {
    if (activeRun) throw new Error('Tạm dừng tạo đề trước khi đổi model.');
    store.data.settings = settingsSchema.parse(input);
    await store.save();
    return store.state();
  });
  handle('job:start', async (input) => {
    if (activeRun) throw new Error('Đang có một phiên tạo đề.');
    if (store.data.job && store.data.job.status !== 'done')
      throw new Error('Tiếp tục hoặc bỏ phiên tạo đề cũ trước khi tạo bộ đề mới.');
    const value = z.object({ documentId: idSchema, options: generationOptionsSchema }).parse(input);
    const document = documents.get(value.documentId);
    if (!document) throw new Error('Chọn lại tài liệu để bắt đầu.');
    if (!store.data.keys.length) throw new Error('Thêm API key trong Cài đặt trước.');
    const allocation = allocateChunks(splitSources(document.units), value.options.count);
    store.data.job = {
      id: randomUUID(),
      document,
      options: value.options,
      ...allocation,
      next: 0,
      questions: [],
      status: 'paused',
      message: 'Đang chuẩn bị…',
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
    if (activeRun) throw new Error('Tạm dừng trước khi bỏ phiên tạo đề.');
    store.data.job = null;
    await store.save();
    return store.state();
  });
  handle('deck:save', async (input) => {
    const deck = deckSchema.parse(input);
    const i = store.data.decks.findIndex((d) => d.id === deck.id);
    if (i === -1) throw new Error('Không tìm thấy bộ đề.');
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
    if (!deck) throw new Error('Không tìm thấy bộ đề.');
    const result = await dialog.showSaveDialog(window, {
      title: 'Xuất bộ đề',
      defaultPath: deck.title.replace(/[<>:"/\\|?*]/g, '_') + '.n2q.json',
      filters: [{ name: 'Note2Quiz', extensions: ['json'] }],
    });
    if (result.canceled || !result.filePath) return false;
    await writeFile(
      result.filePath,
      JSON.stringify(
        {
          format: 'note2quiz',
          version: 1,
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
      title: 'Nhập bộ đề Note2Quiz',
      properties: ['openFile'],
      filters: [{ name: 'Bộ đề Note2Quiz', extensions: ['json'] }],
    });
    if (result.canceled) return null;
    if ((await stat(result.filePaths[0])).size > 15 * 1024 * 1024)
      throw new Error('Bộ đề nhập tối đa 15 MB.');
    let deck;
    try {
      const raw = JSON.parse(await readFile(result.filePaths[0], 'utf8'));
      if (raw.format !== 'note2quiz' || raw.version !== 1) throw new Error();
      deck = deckSchema.parse({
        ...raw.deck,
        id: randomUUID(),
        createdAt: new Date().toISOString(),
        results: {},
        session: null,
        isDemo: false,
      });
    } catch {
      throw new Error('File không phải bộ đề Note2Quiz hợp lệ.');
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
    app.setName('Note2Quiz');
    store = new Store(app.getPath('userData'));
    await store.load();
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
      title: 'Note2Quiz',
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
    register();
    window.once('ready-to-show', () => window.show());
    if (!app.isPackaged && process.env.VITE_DEV_SERVER_URL)
      await window.loadURL('http://127.0.0.1:5173');
    else await window.loadFile(path.join(here, '../dist/index.html'));
  } catch (error) {
    console.error('Startup failed:', error);
    dialog.showErrorBox(
      'Không mở được Note2Quiz',
      `Không đọc hoặc ghi được thư viện tại ${app.getPath('userData')}. Dữ liệu chưa bị xóa. Hãy kiểm tra quyền truy cập và file library.json.`,
    );
    app.quit();
  }
});
app.on('window-all-closed', () => app.quit());

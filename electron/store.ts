import { t } from '../shared/i18n.js';
import { readFile, writeFile, rename, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import {
  deckSchema,
  settingsSchema,
  type Deck,
  type Job,
  type KeyInfo,
  type Settings,
} from '../shared/model.js';

export type StoredKey = KeyInfo & { encrypted: string };
type DiskState = {
  version: 2;
  decks: Deck[];
  settings: Settings;
  keys: StoredKey[];
  job: Job | null;
};
export class Store {
  data: DiskState = {
    version: 2,
    decks: [],
    settings: settingsSchema.parse({}),
    keys: [],
    job: null,
  };
  private pending = Promise.resolve();
  constructor(private directory: string) {}
  async load() {
    await mkdir(this.directory, { recursive: true });
    let text: string;
    try {
      text = await readFile(path.join(this.directory, 'library.json'), 'utf8');
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return;
      throw e;
    }
    const raw = JSON.parse(text);
    if (![1, 2].includes(raw.version)) throw new Error(t('Phiên bản thư viện chưa được hỗ trợ.'));
    this.data = {
      version: 2,
      decks: z.array(deckSchema).parse(raw.decks),
      settings: settingsSchema.parse(raw.settings),
      keys: z
        .array(
          z.object({
            id: z.string(),
            label: z.string(),
            project: z.string(),
            encrypted: z.string(),
            status: z.enum(['ready', 'cooldown', 'invalid']),
            until: z.number().optional(),
            message: z.string().optional(),
          }),
        )
        .parse(raw.keys),
      job: raw.job ?? null,
    };
    if (this.data.job?.status === 'running') {
      this.data.job.status = 'paused';
      this.data.job.message = t('Phiên tạo đề trước đã tạm dừng. Bạn có thể tiếp tục.');
    }
    if (raw.version === 1) {
      try {
        await writeFile(path.join(this.directory, 'library.v1.backup.json'), text, { flag: 'wx' });
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
      }
      await this.save();
    }
  }
  save() {
    const snapshot = JSON.stringify(this.data, null, 2);
    const task = this.pending.then(async () => {
      const target = path.join(this.directory, 'library.json');
      await writeFile(target + '.tmp', snapshot, 'utf8');
      await rename(target + '.tmp', target);
    });
    this.pending = task.catch(() => {});
    return task;
  }
  state() {
    return {
      decks: this.data.decks,
      settings: this.data.settings,
      keys: this.data.keys.map(({ encrypted: _, ...info }) => info),
      job: this.data.job,
    };
  }
}

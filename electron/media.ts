import { t } from '../shared/i18n.js';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile, rename, readdir, unlink } from 'node:fs/promises';
import path from 'node:path';
import { createCanvas, loadImage, type Canvas } from '@napi-rs/canvas';
import type { SourceAsset } from '../shared/model.js';
import type { ReadOptions } from './ocr.js';

export const assetId = (data: Buffer) => createHash('sha256').update(data).digest('hex');
const validId = (id: string) => /^[a-f0-9]{64}$/.test(id);
export class MediaStore {
  readonly directory: string;
  constructor(root: string) {
    this.directory = path.join(root, 'media');
  }
  async put(meta: SourceAsset, data: Buffer) {
    if (!validId(meta.id) || data.length > 3_000_000 || assetId(data) !== meta.id)
      throw Error(t('Ảnh nguồn không hợp lệ.'));
    await mkdir(this.directory, { recursive: true });
    const target = path.join(this.directory, meta.id + '.img');
    try {
      await readFile(target);
      return;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
    }
    await writeFile(target + '.tmp', data);
    await rename(target + '.tmp', target);
  }
  async get(id: string) {
    if (!validId(id)) return null;
    try {
      const data = await readFile(path.join(this.directory, id + '.img'));
      return `data:image/${data[0] === 0xff ? 'jpeg' : 'png'};base64,${data.toString('base64')}`;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw e;
    }
  }
  async import(meta: SourceAsset, uri: string) {
    const m = /^data:image\/(jpeg|png);base64,([A-Za-z0-9+/=]+)$/.exec(uri);
    if (!m) throw Error(t('Ảnh trong bộ đề không hợp lệ.'));
    const data = Buffer.from(m[2], 'base64');
    if (data.length > 3_000_000) throw Error(t('Ảnh trong bộ đề quá lớn.'));
    // Check raster dimensions before asking any decoder to allocate its pixel buffer.
    let width = 0,
      height = 0;
    if (
      m[1] === 'png' &&
      data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) &&
      data.length >= 24
    ) {
      width = data.readUInt32BE(16);
      height = data.readUInt32BE(20);
    } else if (m[1] === 'jpeg' && data[0] === 0xff && data[1] === 0xd8) {
      let at = 2;
      while (at + 8 < data.length) {
        if (data[at] !== 0xff) break;
        const marker = data[at + 1];
        if (marker === 0xd9 || marker === 0xda) break;
        const length = data.readUInt16BE(at + 2);
        if (length < 2 || at + 2 + length > data.length) break;
        if (
          [0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(
            marker,
          )
        ) {
          height = data.readUInt16BE(at + 5);
          width = data.readUInt16BE(at + 7);
          break;
        }
        at += length + 2;
      }
    }
    if (
      !width ||
      !height ||
      width > 4096 ||
      height > 4096 ||
      width !== meta.width ||
      height !== meta.height
    )
      throw Error(t('Kích thước ảnh nguồn không hợp lệ.'));
    await this.put(meta, data);
  }
  async prune(keep: Set<string>) {
    let names: string[];
    try {
      names = await readdir(this.directory);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return;
      throw e;
    }
    for (const name of names)
      if (/^[a-f0-9]{64}\.img$/.test(name) && !keep.has(name.slice(0, 64)))
        await unlink(path.join(this.directory, name));
  }
}

export class AssetCollector {
  readonly assets: Record<string, SourceAsset> = {};
  private bytes = 0;
  constructor(
    private options: ReadOptions,
    private warnings: string[],
  ) {}
  async capture(
    image: Buffer | Canvas,
    label: string,
    kind: SourceAsset['kind'],
  ): Promise<string | undefined> {
    const source = Buffer.isBuffer(image) ? await loadImage(image) : image;
    const scale = Math.min(1, 1280 / source.width, 1600 / source.height);
    const canvas = createCanvas(
      Math.max(1, Math.round(source.width * scale)),
      Math.max(1, Math.round(source.height * scale)),
    );
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    const data = canvas.toBuffer('image/jpeg', 82),
      id = assetId(data);
    if (!this.assets[id]) {
      if (this.bytes + data.length > 20_000_000) {
        if (!this.warnings.includes(t('Ảnh đối chiếu vượt 20 MB; một số khung chỉ giữ phần chữ.')))
          this.warnings.push(t('Ảnh đối chiếu vượt 20 MB; một số khung chỉ giữ phần chữ.'));
        return undefined;
      }
      const meta: SourceAsset = {
        id,
        width: canvas.width,
        height: canvas.height,
        kind,
        label: label.slice(0, 200),
      };
      await this.options.onAsset?.(meta, data);
      this.assets[id] = meta;
      this.bytes += data.length;
    }
    return id;
  }
}

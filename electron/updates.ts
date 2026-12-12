import { t } from '../shared/i18n.js';
import type { AppUpdater } from 'electron-updater';
import { unlink } from 'node:fs/promises';
import path from 'node:path';
import type { UpdateState } from '../shared/model.js';
import {
  installerName,
  verifyInstaller,
  verifyManifest,
  type SignedUpdate,
} from './update-manifest.js';

async function validateDownload(file: string, update: SignedUpdate) {
  if (await verifyInstaller(file, update)) return true;
  // The updater reuses existing downloads in the same session. Drop only this
  // damaged pending installer so a retry actually fetches a replacement.
  if (
    path.basename(path.dirname(file)) === 'pending' &&
    path.basename(file) === installerName(update.version)
  ) {
    await unlink(file).catch(() => {});
  }
  return false;
}

export class Updates {
  state: UpdateState;
  private manifest?: SignedUpdate;
  private installer?: string;

  constructor(
    private updater: AppUpdater | null,
    private publicKey: string,
    private notify: (state: UpdateState) => void,
  ) {
    this.state = { status: updater ? 'idle' : 'manual' };
    if (!updater) return;
    // No download until both the signature and the user's choice have been checked.
    updater.autoDownload = false;
    updater.autoInstallOnAppQuit = false;
    updater.allowDowngrade = false;
    updater.allowPrerelease = false;
    updater.disableWebInstaller = true;
    updater.disableDifferentialDownload = false;
    updater.logger = null;
    updater.on('download-progress', ({ percent }) => {
      if (this.state.status !== 'downloading' || !Number.isFinite(percent)) return;
      const value = Math.max(0, Math.min(100, Math.floor(percent)));
      if (this.state.percent !== value) this.publish({ ...this.state, percent: value });
    });
    updater.on('error', () => {
      // Check and download failures reject their promises. Launch failures are events.
      if (this.state.status === 'installing')
        this.fail(t('Không mở được bộ cài. Hãy thử lại hoặc tải từ GitHub.'));
    });
  }

  private publish(state: UpdateState) {
    this.state = state;
    this.notify(state);
  }

  private fail(message: string) {
    this.manifest = undefined;
    this.installer = undefined;
    this.publish({ status: 'error', message });
  }

  async check(reason: 'startup' | 'background' | 'manual' = 'manual') {
    // A manual check during launch takes precedence over the automatic one.
    if (reason === 'startup' && this.state.status !== 'idle') return;
    if (!this.updater || !['idle', 'current', 'error'].includes(this.state.status)) return;
    this.publish({ status: 'checking' });
    try {
      const result = await this.updater.checkForUpdates();
      const update = verifyManifest(result?.updateInfo, this.publicKey);
      if (!result || !update) {
        this.fail(t('Không xác minh được chữ ký bản cập nhật. Hãy kiểm tra lại sau.'));
        return;
      }
      if (!result.isUpdateAvailable) {
        this.publish({ status: 'current' });
        return;
      }
      this.manifest = update;
      this.publish({
        status: 'available',
        version: update.version,
        size: update.files[0].size,
        startup: reason === 'startup',
      });
    } catch {
      this.fail(
        t(
          'Chưa lấy được bản cập nhật. Hãy kiểm tra mạng và thử lại. Nếu kho còn riêng tư, hãy tải qua GitHub.',
        ),
      );
    }
  }

  async download() {
    const update = this.manifest;
    if (!this.updater || this.state.status !== 'available' || !update) return;
    this.publish({ status: 'downloading', version: update.version, percent: 0 });
    try {
      const [file] = await this.updater.downloadUpdate();
      if (!file || !(await validateDownload(file, update))) {
        this.fail(t('Tệp tải về không khớp với bản đã ký. Hãy kiểm tra lại.'));
        return;
      }
      this.installer = file;
      this.publish({ status: 'ready', version: update.version });
    } catch {
      this.fail(
        t('Chưa tải được bản cập nhật hợp lệ. Hãy kiểm tra mạng, dung lượng trống rồi thử lại.'),
      );
    }
  }

  async install(save: () => Promise<void>) {
    const update = this.manifest;
    if (!this.updater || this.state.status !== 'ready' || !this.installer || !update) return;
    this.publish({ status: 'installing', version: update.version });
    try {
      await save();
      // The user may have kept the downloaded installer for hours before restarting.
      if (!(await validateDownload(this.installer, update))) {
        this.fail(t('Bộ cài đã thay đổi. Hãy tải lại bản cập nhật.'));
        return;
      }
      this.updater.quitAndInstall(true, true);
    } catch {
      this.fail(t('Không thể lưu tiến độ hoặc mở bộ cài. Hãy kiểm tra lại trước khi cập nhật.'));
    }
  }
}

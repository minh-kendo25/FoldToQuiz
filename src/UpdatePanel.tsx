import { t } from '../shared/i18n.js';
import {
  ArrowUpRight,
  CheckCircle2,
  Download,
  LoaderCircle,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import type { UpdateState } from '../shared/model';
import { version } from '../package.json';
import { Button } from './ui';

type PanelProps = {
  update: UpdateState;
  blocked: boolean;
  close: () => void;
  run: (action: () => Promise<void>) => void;
};

const api = window.note2quiz;

export function UpdatePanel({ update, blocked, close, run }: PanelProps) {
  const { status } = update;
  return (
    <>
      <p className="update-version">
        {t('Phiên bản đang dùng ·')} {version}
      </p>
      <div className="update-info" role="status">
        {status === 'manual' && (
          <p>
            {t(
              'Bản cài Windows hỗ trợ cập nhật trong ứng dụng. Với bản portable, hãy tải bản mới trên GitHub.',
            )}
          </p>
        )}
        {(status === 'idle' || status === 'checking') && (
          <span>
            <LoaderCircle size={18} className="spin" /> {t('Đang kiểm tra phiên bản…')}
          </span>
        )}
        {status === 'current' && (
          <span>
            <CheckCircle2 size={18} /> {t('Bạn đang dùng phiên bản mới nhất.')}
          </span>
        )}
        {status === 'error' && <p>{update.message}</p>}
        {status === 'available' && (
          <>
            <span>
              <Download size={18} /> {t('Có bản mới')} {update.version}
            </span>
            <p>
              {t(
                'Bạn có thể tiếp tục học trong lúc tải. FoldToQuiz ưu tiên tải phần thay đổi. Nếu cần tải cả bộ cài, dung lượng khoảng',
              )}{' '}
              {Math.ceil(update.size / 1_000_000)} MB.
            </p>
          </>
        )}
        {status === 'downloading' && (
          <>
            <span>
              {t('Đang tải bản')} {update.version} · {update.percent}%
            </span>
            <progress value={update.percent} max={100} aria-label={t('Tiến độ tải bản cập nhật')} />
            <p>{t('Bạn có thể đóng hộp thoại này và tiếp tục học.')}</p>
          </>
        )}
        {status === 'ready' && (
          <>
            <span>
              <ShieldCheck size={18} /> {t('Đã xác minh bản')} {update.version}
            </span>
            <p>
              {blocked
                ? t('Hãy chờ thao tác đang chạy hoàn tất hoặc tạm dừng tạo đề trước khi cập nhật.')
                : t(
                    'Hãy lưu các chỉnh sửa trước khi cập nhật. FoldToQuiz sẽ đóng và tự mở lại sau khi cài xong. Quá trình này có thể mất vài phút. Vui lòng không mở thêm bộ cài.',
                  )}
            </p>
          </>
        )}
        {status === 'installing' && (
          <span>
            <LoaderCircle size={18} className="spin" /> {t('Đang lưu tiến độ và chuẩn bị cài đặt…')}
          </span>
        )}
      </div>
      {status !== 'installing' && (
        <div className="modal-actions">
          {['current', 'error', 'manual'].includes(status) && (
            <Button variant="ghost" onClick={() => run(api.openLatestRelease)}>
              GitHub <ArrowUpRight size={15} />
            </Button>
          )}
          {status === 'error' && (
            <Button variant="secondary" onClick={() => run(api.checkUpdate)}>
              <RefreshCw size={16} /> {t('Thử lại')}
            </Button>
          )}
          {status === 'available' && (
            <>
              <Button variant="secondary" onClick={close}>
                {t('Để sau')}
              </Button>
              <Button onClick={() => run(api.downloadUpdate)}>
                <Download size={16} /> {t('Tải bản cập nhật')}
              </Button>
            </>
          )}
          {status === 'ready' && (
            <>
              <Button variant="secondary" onClick={close}>
                {t('Để sau')}
              </Button>
              <Button disabled={blocked} onClick={() => run(api.installUpdate)}>
                <RefreshCw size={16} /> {t('Cài và mở lại')}
              </Button>
            </>
          )}
          {['manual', 'downloading', 'checking', 'current'].includes(status) && (
            <Button variant="secondary" onClick={close}>
              {t('Đóng cửa sổ')}
            </Button>
          )}
        </div>
      )}
    </>
  );
}

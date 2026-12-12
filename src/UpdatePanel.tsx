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
      <p className="update-version">Phiên bản đang dùng · {version}</p>
      <div className="update-info" role="status">
        {status === 'manual' && (
          <p>
            Bản cài Windows hỗ trợ cập nhật trong ứng dụng. Với bản portable, hãy tải bản mới trên
            GitHub.
          </p>
        )}
        {(status === 'idle' || status === 'checking') && (
          <span>
            <LoaderCircle size={18} className="spin" /> Đang kiểm tra phiên bản…
          </span>
        )}
        {status === 'current' && (
          <span>
            <CheckCircle2 size={18} /> Bạn đang dùng phiên bản mới nhất.
          </span>
        )}
        {status === 'error' && <p>{update.message}</p>}
        {status === 'available' && (
          <>
            <span>
              <Download size={18} /> Có bản mới {update.version}
            </span>
            <p>
              Bạn có thể tiếp tục học trong lúc tải. FoldToQuiz ưu tiên tải phần thay đổi. Nếu cần
              tải cả bộ cài, dung lượng khoảng {Math.ceil(update.size / 1_000_000)} MB.
            </p>
          </>
        )}
        {status === 'downloading' && (
          <>
            <span>
              Đang tải bản {update.version} · {update.percent}%
            </span>
            <progress value={update.percent} max={100} aria-label="Tiến độ tải bản cập nhật" />
            <p>Bạn có thể đóng hộp thoại này và tiếp tục học.</p>
          </>
        )}
        {status === 'ready' && (
          <>
            <span>
              <ShieldCheck size={18} /> Đã xác minh bản {update.version}
            </span>
            <p>
              {blocked
                ? 'Hãy chờ thao tác đang chạy hoàn tất hoặc tạm dừng tạo đề trước khi cập nhật.'
                : 'Hãy lưu các chỉnh sửa còn dang dở. FoldToQuiz sẽ đóng, cài bản mới rồi tự mở lại.'}
            </p>
          </>
        )}
        {status === 'installing' && (
          <span>
            <LoaderCircle size={18} className="spin" /> Đang lưu tiến độ và chuẩn bị cài đặt…
          </span>
        )}
      </div>
      {status !== 'installing' && (
        <div className="modal-actions">
          {['current', 'error', 'manual', 'available'].includes(status) && (
            <Button variant="ghost" onClick={() => run(api.openLatestRelease)}>
              GitHub <ArrowUpRight size={15} />
            </Button>
          )}
          {status === 'error' && (
            <Button variant="secondary" onClick={() => run(api.checkUpdate)}>
              <RefreshCw size={16} /> Thử lại
            </Button>
          )}
          {status === 'available' && (
            <Button onClick={() => run(api.downloadUpdate)}>Tải bản cập nhật</Button>
          )}
          {status === 'ready' && (
            <>
              <Button variant="secondary" onClick={close}>
                Để sau
              </Button>
              <Button disabled={blocked} onClick={() => run(api.installUpdate)}>
                <RefreshCw size={16} /> Cài và mở lại
              </Button>
            </>
          )}
          {['manual', 'downloading', 'checking', 'current'].includes(status) && (
            <Button variant="secondary" onClick={close}>
              Đóng cửa sổ
            </Button>
          )}
        </div>
      )}
    </>
  );
}

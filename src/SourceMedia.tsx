import { t } from '../shared/i18n.js';
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import type { SourceAsset, Question } from '../shared/model';
export const AssetContext = createContext<Record<string, SourceAsset>>({});
const cache = new Map<string, Promise<string | null>>();
function load(id: string) {
  let task = cache.get(id);
  if (!task) {
    task = window.note2quiz.asset(id).catch(() => null);
    cache.set(id, task);
    if (cache.size > 48) cache.delete(cache.keys().next().value!);
  }
  return task;
}
function AssetImage({ asset }: { asset: SourceAsset }) {
  const [src, setSrc] = useState<string | null | undefined>(),
    [zoom, setZoom] = useState(false);
  const ref = useRef<HTMLElement>(null),
    dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    let alive = true;
    const observer = new IntersectionObserver(
      (entries) => {
        if (
          entries.some(
            (e) =>
              e.isIntersecting && e.boundingClientRect.width > 0 && e.boundingClientRect.height > 0,
          )
        ) {
          observer.disconnect();
          void load(asset.id).then((s) => {
            if (alive) setSrc(s);
          });
        }
      },
      { rootMargin: '200px' },
    );
    if (ref.current) observer.observe(ref.current);
    return () => {
      alive = false;
      observer.disconnect();
    };
  }, [asset.id]);
  useEffect(() => {
    if (zoom) dialog.current?.showModal();
  }, [zoom]);
  return (
    <figure className="source-image" ref={ref}>
      <figcaption>
        {asset.kind === 'question' ? t('Ảnh câu hỏi') : t('Đáp án trong tài liệu')}
      </figcaption>
      {src === undefined ? (
        <span className="muted">{t('Đang tải ảnh gốc…')}</span>
      ) : src === null ? (
        <span className="text-amber">
          {t('Không tìm thấy ảnh nguồn. Hãy nhập lại tài liệu để đối chiếu.')}
        </span>
      ) : (
        <>
          <img
            src={src}
            width={asset.width}
            height={asset.height}
            alt={
              asset.kind === 'question'
                ? t('Khung câu hỏi gốc')
                : t('Vùng đáp án và lời giải trong tài liệu gốc')
            }
          />
          <button className="button ghost" onClick={() => setZoom(true)}>
            {t('Phóng to ảnh')}
          </button>
        </>
      )}
      {zoom && src && (
        <dialog
          ref={dialog}
          className="asset-dialog"
          onCancel={() => setZoom(false)}
          onClick={(e) => {
            if (e.target === dialog.current) {
              dialog.current?.close();
              setZoom(false);
            }
          }}
        >
          <button
            className="button secondary"
            onClick={() => {
              dialog.current?.close();
              setZoom(false);
            }}
          >
            {t('Đóng ảnh')}
          </button>
          <img src={src} alt={t('Ảnh nguồn phóng to')} />
        </dialog>
      )}
    </figure>
  );
}
export function SourceImages({
  ids,
  kind = 'all',
}: {
  ids?: string[];
  kind?: 'all' | 'question' | 'evidence';
}) {
  const assets = useContext(AssetContext);
  const items = (ids ?? [])
    .map((id) => assets[id])
    .filter((a) => a && (kind === 'all' || a.kind === kind));
  return items.length ? (
    <div className="source-images">
      {items.map((a) => (
        <AssetImage key={a.id} asset={a} />
      ))}
    </div>
  ) : null;
}
export function QuestionImage({ question }: { question: Question }) {
  const [open, setOpen] = useState(!!question.showSourceImage);
  useEffect(() => setOpen(!!question.showSourceImage), [question.id, question.showSourceImage]);
  if (!question.sourceAssetIds?.length) return null;
  return (
    <div className="question-image">
      <button className="button ghost" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? t('Ẩn ảnh câu hỏi') : t('Xem ảnh câu hỏi gốc')}
      </button>
      {open && <SourceImages ids={question.sourceAssetIds} kind="question" />}
    </div>
  );
}

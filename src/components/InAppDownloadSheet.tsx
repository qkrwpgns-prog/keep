import { useEffect, useState } from 'react';
import { detectInApp, externalOpenUrl, inAppName } from '../lib/inapp';
import { downloadBlob, INAPP_DOWNLOAD_EVENT, type PendingDownload } from '../lib/share';

/** 앱 안 브라우저에서 파일을 저장하려 할 때 띄우는 안내 */
export function InAppDownloadSheet() {
  const [pending, setPending] = useState<PendingDownload | null>(null);
  useEffect(() => {
    const on = (e: Event) => setPending((e as CustomEvent<PendingDownload>).detail);
    window.addEventListener(INAPP_DOWNLOAD_EVENT, on);
    return () => window.removeEventListener(INAPP_DOWNLOAD_EVENT, on);
  }, []);
  if (!pending) return null;
  const kind = detectInApp(navigator.userAgent) || 'other';
  const ext = externalOpenUrl(kind, location.href);
  const file = new File([pending.blob], pending.name, { type: pending.blob.type });
  const canShareFile = typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });
  const close = () => setPending(null);
  return (
    <div className="sheet-bg" onClick={(e) => e.target === e.currentTarget && close()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="dl-title">
        <h2 id="dl-title">파일 저장하기</h2>
        <p className="muted">{inAppName[kind]} 안의 브라우저는 파일 저장을 막는 경우가 많아요. 아래 방법 중 하나를 골라 주세요.</p>
        <p className="faint" style={{ margin: '4px 0 12px', wordBreak: 'break-all' }}>{pending.name}</p>
        {canShareFile && (
          <button className="btn primary block" onClick={async () => {
            try { await navigator.share({ files: [file], title: pending.name }); close(); } catch { /* 취소 */ }
          }}>공유로 보내기 (파일 앱·카톡 나에게)</button>
        )}
        {ext
          ? <a className="btn block" style={{ marginTop: 8 }} href={ext} onClick={() => setTimeout(close, 300)}>외부 브라우저에서 열기</a>
          : <div className="notice" style={{ marginTop: 8 }}>오른쪽 위(또는 아래) 메뉴에서 <b>‘다른 브라우저로 열기’</b>를 누른 뒤 다시 저장해 주세요.</div>}
        <p className="faint" style={{ marginTop: 6 }}>외부 브라우저에서는 로그인이 따로라, 같은 이메일로 한 번 더 로그인해야 해요. 그 뒤 같은 버튼을 다시 누르면 저장돼요.</p>
        <button className="btn ghost block" style={{ marginTop: 8 }} onClick={() => { downloadBlob(pending.name, pending.blob); close(); }}>그래도 여기서 저장해 보기</button>
        <button className="btn ghost block" onClick={close}>닫기</button>
      </div>
    </div>
  );
}

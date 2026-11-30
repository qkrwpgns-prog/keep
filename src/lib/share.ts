import { detectInApp } from './inapp';

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { /* 복사 불가 */ }
    ta.remove();
    return ok;
  }
}

/** 카톡 등 공유 시트. 없으면 복사로 대체. 결과: 'shared' | 'copied' | 'failed' | 'cancelled' */
export async function shareText(text: string, url?: string): Promise<'shared' | 'copied' | 'failed' | 'cancelled'> {
  if (navigator.share) {
    try { await navigator.share(url ? { text, url } : { text }); return 'shared'; }
    catch (e) { if ((e as Error)?.name === 'AbortError') return 'cancelled'; }
  }
  return (await copyText(url && !text.includes(url) ? `${text} ${url}` : text)) ? 'copied' : 'failed';
}

/** 실제 다운로드(링크 클릭) */
export function downloadBlob(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export interface PendingDownload { name: string; blob: Blob }
export const INAPP_DOWNLOAD_EVENT = 'keep:inapp-download';

/**
 * 파일 저장. 카톡 같은 앱 안 브라우저는 다운로드를 막는 경우가 많아서,
 * 그때는 저장 안내 시트(InAppDownloadSheet)를 띄워 공유·외부 브라우저·그래도 저장 중에서 고르게 한다.
 */
/** 반환: true = 바로 저장함, false = 앱 안 브라우저라 안내 시트로 넘김 */
export function saveFile(name: string, data: Blob | string, type = 'text/plain'): boolean {
  const blob = data instanceof Blob ? data : new Blob([data], { type: type + ';charset=utf-8' });
  if (detectInApp(navigator.userAgent)) {
    window.dispatchEvent(new CustomEvent<PendingDownload>(INAPP_DOWNLOAD_EVENT, { detail: { name, blob } }));
    return false;
  }
  downloadBlob(name, blob);
  return true;
}

export const safeName = (s: string) => String(s || '약속').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 40);
export const isKakaoInApp = () => detectInApp(navigator.userAgent) === 'kakao';
export const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent);

// 앱 안 브라우저(카톡·인스타·네이버 등) 감지와 외부 브라우저로 여는 주소.
// 앱 안 브라우저는 파일 다운로드를 막는 경우가 많아서, 저장 전에 다른 길을 안내한다.
export type InApp = 'kakao' | 'line' | 'naver' | 'instagram' | 'facebook' | 'band' | 'other';

export function detectInApp(ua: string): InApp | null {
  if (/KAKAOTALK/i.test(ua)) return 'kakao';
  if (/\bLine\//i.test(ua)) return 'line';
  if (/NAVER\(inapp/i.test(ua)) return 'naver';
  if (/Instagram/i.test(ua)) return 'instagram';
  if (/FBAN|FBAV|FB_IAB/i.test(ua)) return 'facebook';
  if (/BAND\//i.test(ua)) return 'band';
  if (/; wv\)/.test(ua) && /Android/i.test(ua)) return 'other';
  return null;
}

export const inAppName: Record<InApp, string> = { kakao: '카카오톡', line: '라인', naver: '네이버', instagram: '인스타그램', facebook: '페이스북', band: '밴드', other: '앱' };

/** 외부 브라우저로 여는 주소. 확실히 동작하는 방법이 없으면 null(메뉴에서 '다른 브라우저로 열기' 안내) */
export function externalOpenUrl(kind: InApp, url: string): string | null {
  if (kind === 'kakao') return `kakaotalk://web/openExternal?url=${encodeURIComponent(url)}`;
  if (kind === 'line') {
    // 해시(#/p/…) 앞쪽 주소에 붙여야 라인이 읽는다
    const i = url.indexOf('#'), base = i < 0 ? url : url.slice(0, i), hash = i < 0 ? '' : url.slice(i);
    return base + (base.includes('?') ? '&' : '?') + 'openExternalBrowser=1' + hash;
  }
  return null;
}

// 웹 푸시 지원 판단(순수 함수: 브라우저 전역 없이 테스트 가능)
import { detectInApp } from './inapp';

export type PushSupport = 'ok' | 'no-key' | 'kakao' | 'inapp' | 'ios-install' | 'ios-old' | 'unsupported' | 'denied';

/** iOS 버전(아이폰·아이패드가 아니면 null). 'OS 17_4' → 17.4 */
export function iosVersion(ua: string): number | null {
  if (!/iPhone|iPad|iPod/.test(ua)) return null;
  const m = ua.match(/OS (\d+)[_.](\d+)/);
  return m ? Number(m[1]) + Number(m[2]) / 10 : null;
}

export interface PushEnv { ua: string; standalone: boolean; vapid: boolean; hasSW: boolean; hasPush: boolean; permission: string | null }
/**
 * 이 기기에서 웹 푸시를 받을 수 있는지. 아이폰은 iOS 16.4 이상 + 홈 화면에 추가한 앱에서만 된다.
 * 순수 함수라 테스트에서 여러 기기를 흉내 낼 수 있다.
 */
export function pushSupportFor(e: PushEnv): PushSupport {
  if (!e.vapid) return 'no-key';
  const inapp = detectInApp(e.ua);
  if (inapp === 'kakao') return 'kakao';
  if (inapp) return 'inapp';
  const ios = iosVersion(e.ua);
  if (ios !== null && ios < 16.4) return 'ios-old';
  if (ios !== null && !e.standalone) return 'ios-install';
  if (!e.hasSW || !e.hasPush || e.permission === null) return 'unsupported';
  if (e.permission === 'denied') return 'denied';
  return 'ok';
}

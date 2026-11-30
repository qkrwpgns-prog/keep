import { describe, expect, it } from 'vitest';
import { iosVersion, pushSupportFor } from '../../src/lib/pushSupport.ts';

const IOS = (v: string) => `Mozilla/5.0 (iPhone; CPU iPhone OS ${v} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1`;
const AND = 'Mozilla/5.0 (Linux; Android 14; SM-S918N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36';
const base = { vapid: true, hasSW: true, hasPush: true, permission: 'default', standalone: false };

describe('푸시 지원 판단', () => {
  it('iOS 버전 읽기', () => {
    expect(iosVersion(IOS('17_4'))).toBe(17.4);
    expect(iosVersion(AND)).toBeNull();
  });
  it('아이폰: 16.4 미만은 업데이트, 홈 화면 앱이 아니면 설치 안내, 설치했으면 가능', () => {
    expect(pushSupportFor({ ...base, ua: IOS('16_3') })).toBe('ios-old');
    expect(pushSupportFor({ ...base, ua: IOS('18_0') })).toBe('ios-install');
    expect(pushSupportFor({ ...base, ua: IOS('18_0'), standalone: true })).toBe('ok');
  });
  it('카톡·다른 인앱·차단·키 없음', () => {
    expect(pushSupportFor({ ...base, ua: IOS('18_0') + ' KAKAOTALK 10.8.0' })).toBe('kakao');
    expect(pushSupportFor({ ...base, ua: IOS('18_0') + ' Instagram 300.0' })).toBe('inapp');
    expect(pushSupportFor({ ...base, ua: AND, permission: 'denied' })).toBe('denied');
    expect(pushSupportFor({ ...base, ua: AND, vapid: false })).toBe('no-key');
    expect(pushSupportFor({ ...base, ua: AND })).toBe('ok');
  });
});

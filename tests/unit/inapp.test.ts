import { describe, expect, it } from 'vitest';
import { detectInApp, externalOpenUrl } from '../../src/lib/inapp.ts';

const KAKAO_IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 KAKAOTALK 10.8.0';
const KAKAO_AND = 'Mozilla/5.0 (Linux; Android 14; SM-S918N Build/UP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0 Mobile Safari/537.36;KAKAOTALK 2410200';
const INSTA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 300.0';
const CHROME = 'Mozilla/5.0 (Linux; Android 14; SM-S918N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36';
const SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const URL0 = 'https://qkrwpgns-prog.github.io/keep/#/p/K7MX2QPA';

describe('앱 안 브라우저', () => {
  it('카톡·인스타는 감지, 일반 크롬·사파리는 아님', () => {
    expect([KAKAO_IOS, KAKAO_AND, INSTA, CHROME, SAFARI].map(detectInApp)).toEqual(['kakao', 'kakao', 'instagram', null, null]);
  });
  it('외부 브라우저 주소: 카톡 스킴, 라인 파라미터, 그 밖은 없음(메뉴 안내)', () => {
    expect(externalOpenUrl('kakao', URL0)).toBe('kakaotalk://web/openExternal?url=' + encodeURIComponent(URL0));
    expect(externalOpenUrl('line', URL0)).toBe('https://qkrwpgns-prog.github.io/keep/?openExternalBrowser=1#/p/K7MX2QPA');
    expect(externalOpenUrl('instagram', URL0)).toBeNull();
  });
});

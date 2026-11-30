import { describe, expect, it } from 'vitest';
import { appendSpoken, speechErrorText } from '../../src/lib/voiceText.ts';
import { ruleExtract } from '../../supabase/functions/_shared/domain/rules.ts';

describe('음성으로 약속 만들기', () => {
  it('말한 내용을 이름: 한 줄로 붙인다', () => {
    expect(appendSpoken('', ' 민수한테  30만 원 빌려줬어 ', '박제훈')).toBe('박제훈: 민수한테 30만 원 빌려줬어');
    expect(appendSpoken('민수: 고마워\n', '다음 달 15일까지 갚기로 했어', '')).toBe('민수: 고마워\n나: 다음 달 15일까지 갚기로 했어');
    expect(appendSpoken('그대로', '   ', '나')).toBe('그대로');
  });
  it('받아쓴 문장도 규칙 추출로 금액·기한을 찾는다', () => {
    const raw = appendSpoken('', '민수한테 30만원 빌려줬고 12월 15일까지 계좌로 갚기로 했어', '박제훈');
    const r = ruleExtract({ raw, tpl: 'loan', myName: '박제훈' }, '2026-11-30');
    expect(r.amount).toBe(300000);
    expect(r.deadline).toBe('2026-12-15');
  });
  it('오류 안내', () => {
    expect(speechErrorText('not-allowed')).toContain('마이크 권한');
    expect(speechErrorText('aborted')).toBe('');
  });
});

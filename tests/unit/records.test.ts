import { describe, expect, it } from 'vitest';
import { csvCell, recordsCsv, toCsv } from '../../src/lib/records.ts';

describe('내 기록 내보내기 CSV', () => {
  it('쉼표·따옴표·줄바꿈 감싸기, 수식 주입 막기', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('그는 "네"라고')).toBe('"그는 ""네""라고"');
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell(null)).toBe('');
    expect(toCsv([['a', 1]]).startsWith('﻿a,1')).toBe(true);
  });
  it('약속별 한 줄: 내 역할·상대·상환·확인코드', () => {
    const doc = { id: 'p1', code: 'K7MX2QPA', tpl: 'loan', title: '민수 30만원', aName: '박제훈', bName: '김민수', amount: 300000, item: '', task: '', deadline: '2026-12-15', status: 'active', createdAt: '2026-11-16T01:00:00Z', currentHash: 'a3f19c0e5b7d2e88' + '0'.repeat(48), sigA: { at: '', sha: 'x' }, sigB: { at: '', sha: 'y' }, isDemo: false } as never;
    const csv = recordsCsv([{ doc, myRole: 'B' }], { p1: [{ amount: 100000, confirmed_by_a: true }] });
    const line = csv.split('\r\n')[1];
    expect(line).toBe('K7MX2QPA,민수 30만원,금전 차용증,상대방(빌린 사람),박제훈,,300000,100000,200000,2026-12-15,진행 중,2026.11.16 10:00,A3F1-9C0E-5B7D,');
  });
});

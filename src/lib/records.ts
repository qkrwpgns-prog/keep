// 내 기록 내보내기: 약속 목록 CSV(엑셀에서 바로 열리게 BOM 포함). 순수 함수라 테스트 가능
import { TPL, STATUS } from '@domain/templates.ts';
import { stamp } from '@domain/dates.ts';
import { shortCode } from '@domain/canonical.ts';
import { ledgerOf, type PaymentLike } from '@domain/ledger.ts';
import type { PromiseDoc } from '@domain/types.ts';

/** CSV 한 칸: 쉼표·따옴표·줄바꿈이 있으면 따옴표로 감싸고, 수식으로 읽히는 앞글자(=,+,-,@)는 막는다 */
export function csvCell(v: unknown): string {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
export const toCsv = (rows: unknown[][]) => '﻿' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';

export interface RecordItem { doc: PromiseDoc; myRole: 'A' | 'B' }
export const RECORD_HEADER = ['증서번호', '제목', '종류', '내 역할', '상대', '내용', '금액(원)', '확인된 상환(원)', '남은 금액(원)', '기한', '상태', '작성 시각', '확인코드', '시연'];

export function recordsCsv(items: RecordItem[], payments: Record<string, PaymentLike[]>): string {
  const rows = items.map(({ doc: d, myRole }) => {
    const T = TPL[d.tpl];
    const l = ledgerOf(d, payments[d.id] || []);
    const content = T.kind === 'money' ? '' : T.kind === 'item' ? d.item : d.task;
    return [
      d.code, d.title, T.name, myRole === 'A' ? `작성자(${T.a})` : `상대방(${T.b})`, myRole === 'A' ? d.bName : d.aName, content,
      d.amount ?? '', l ? l.paid : '', l ? l.remaining : '', d.deadline, STATUS[d.status]?.t || d.status,
      d.createdAt ? stamp(d.createdAt) : '', d.sigA && d.sigB && d.currentHash ? shortCode(d.currentHash) : '', d.isDemo ? '예' : '',
    ];
  });
  return toCsv([RECORD_HEADER, ...rows]);
}

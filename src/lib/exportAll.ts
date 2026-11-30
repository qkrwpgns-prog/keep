// 내 기록 전부 내보내기(ZIP): 약속 목록 CSV, 원본 데이터 JSON, 양쪽 서명된 증서 파일(위변조 확인 가능), 안내문
import { certFlag } from '@domain/certificate.ts';
import { supabase } from './supabase';
import { listMine, loadSignatures } from './api';
import { exportCertFile } from './exportCert';
import { sigImg } from './sigimg';
import { safeName } from './share';
import { recordsCsv } from './records';
import type { EventRow } from '@domain/events.ts';

async function byPromise<T extends { promise_id: string }>(table: string, cols: string, ids: string[], order = 'created_at'): Promise<Record<string, T[]>> {
  const out: Record<string, T[]> = {};
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await supabase.from(table).select(cols).in('promise_id', ids.slice(i, i + 100)).order(order);
    if (error) throw new Error('기록을 불러오지 못했어요.');
    for (const r of (data || []) as unknown as T[]) (out[r.promise_id] ||= []).push(r);
  }
  return out;
}

const README = (n: number, certs: number, at: string) => `키프(Keep) 내 기록 내보내기
만든 시각: ${at}

이 압축 파일에 든 것
- 약속목록.csv : 내 약속 ${n}건을 한 줄씩(엑셀·구글 시트에서 열기). 금액은 원 단위
- 증서/ : 양쪽이 서명한 증서 ${certs}건의 파일(HTML). 브라우저로 열어 보거나, 키프의 '위변조 확인'에 올려 원본인지 검사할 수 있어요
- 원본데이터.json : 약속·당사자·증거 기록(해시 사슬)·상환·요청 원본. 다른 서비스로 옮기거나 보관할 때 쓰세요

주의
- 개인정보(이름·계좌 등)가 들어 있어요. 안전한 곳에 보관하고 함부로 공유하지 마세요.
- 서명 그림·송금 캡처 원본 이미지는 포함하지 않아요(증서 파일에는 서명 그림이 들어 있어요).
- 키프는 약속의 증거를 남기고 이행을 돕는 도구입니다. 법률 자문이 아니며, 증서는 공증·강제집행력이 있는 문서가 아닙니다.
`;

export async function exportAllRecords(userId: string, onProgress: (msg: string) => void): Promise<{ name: string; blob: Blob; count: number }> {
  onProgress('약속 목록을 불러오는 중…');
  const items = await listMine(userId);
  const ids = items.map((x) => x.doc.id);
  onProgress('상환·증거 기록을 불러오는 중…');
  const [payments, events, requests] = await Promise.all([
    byPromise<{ promise_id: string; amount: number | null; confirmed_by_a: boolean | null }>('payments', 'id, promise_id, amount, paid_on, installment_no, note, confirmed_by_a, created_at', ids),
    byPromise<EventRow & { promise_id: string }>('events', '*', ids, 'id'),
    byPromise<{ promise_id: string }>('requests', '*', ids),
  ]);
  const files: Record<string, Uint8Array> = {};
  const enc = new TextEncoder();
  const signed = items.filter((x) => x.doc.sigA && x.doc.sigB);
  for (let i = 0; i < signed.length; i++) {
    const { doc } = signed[i];
    onProgress(`증서 파일 만드는 중… (${i + 1}/${signed.length})`);
    try {
      const sigs = await loadSignatures(doc.id, (doc.sigA?.sha || '') + (doc.sigB?.sha || ''));
      const html = exportCertFile(doc, { sigImgA: sigImg(sigs.A), sigImgB: sigImg(sigs.B), events: events[doc.id] || [], flag: certFlag({ isDemo: doc.isDemo, legacy: false }) });
      files[`증서/${doc.code}_${safeName(doc.title)}.html`] = enc.encode(html);
    } catch { /* 한 건 실패해도 나머지는 만든다 */ }
  }
  const at = new Date();
  files['약속목록.csv'] = enc.encode(recordsCsv(items, payments));
  files['원본데이터.json'] = enc.encode(JSON.stringify({
    app: 'keep', exportedAt: at.toISOString(), count: items.length,
    promises: items.map(({ doc, myRole }) => ({ myRole, doc, events: events[doc.id] || [], payments: payments[doc.id] || [], requests: requests[doc.id] || [] })),
  }, null, 2));
  files['읽어주세요.txt'] = enc.encode(README(items.length, Object.keys(files).filter((k) => k.startsWith('증서/')).length, at.toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })));
  onProgress('압축하는 중…');
  const { zipSync } = await import('fflate');
  const zip = zipSync(files, { level: 6 });
  const d = at.toISOString().slice(0, 10).replace(/-/g, '');
  return { name: `키프_내기록_${d}.zip`, blob: new Blob([zip as Uint8Array<ArrayBuffer>], { type: 'application/zip' }), count: items.length };
}

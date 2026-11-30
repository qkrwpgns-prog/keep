import { useState } from 'react';
import { won } from '@domain/korean.ts';
import { korDate } from '@domain/dates.ts';
import { ai, aiReasonText } from '../lib/api';
import { shrinkImage } from '../lib/image';

export interface ReceiptReading { readable: boolean; total: number | null; store: string; date: string; items: { name: string; amount: number }[] }

/** 여러 명 정산: 영수증 사진을 AI로 읽어 총액·가게·날짜를 채운다(사진은 키프에 저장하지 않음) */
export function ReceiptScan({ loggedIn, onRead, onError }: { loggedIn: boolean; onRead: (r: ReceiptReading) => void; onError: (m: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState<ReceiptReading | null>(null);
  if (!loggedIn) return <p className="faint" style={{ margin: '4px 0 8px' }}>로그인하면 영수증 사진으로 총액을 채울 수 있어요.</p>;
  return (
    <div style={{ margin: '4px 0 8px' }}>
      <label className={'btn small' + (busy ? ' disabled' : '')} aria-disabled={busy}>
        {busy ? <><span className="spin" /> 영수증 읽는 중…</> : '🧾 영수증 사진으로 채우기'}
        <input type="file" accept="image/*" capture="environment" hidden disabled={busy} onChange={async (e) => {
          const file = e.target.files?.[0]; e.target.value = '';
          if (!file) return;
          setBusy(true);
          try {
            const img = await shrinkImage(file);
            const r = await ai<ReceiptReading>({ action: 'receipt', image: { mediaType: img.mediaType, data: img.data } });
            if (!r.ai) { onError(aiReasonText(r.reason).replace('기본 방식으로 채웠어요', '총액을 직접 적어 주세요')); return; }
            if (!r.data.readable || !r.data.total) { onError('영수증의 금액을 읽지 못했어요. 밝은 곳에서 영수증 전체가 보이게 다시 찍어 주세요.'); return; }
            setLast(r.data); onRead(r.data);
          } catch (err) { onError((err as Error).message); } finally { setBusy(false); }
        }} />
      </label>
      {last && (
        <div className="quote" style={{ marginTop: 8, fontSize: 13 }}>
          <b>{last.store || '영수증'}</b>{last.date ? ` · ${korDate(last.date)}` : ''} · 합계 <b>{won(last.total)}</b>
          {last.items.length > 0 && <>{'\n'}{last.items.slice(0, 6).map((x) => `${x.name} ${won(x.amount)}`).join(', ')}{last.items.length > 6 ? ` 외 ${last.items.length - 6}개` : ''}</>}
          {'\n'}AI가 읽은 값이에요. 총액이 맞는지 확인해 주세요.
        </div>
      )}
      <p className="faint" style={{ marginTop: 4, fontSize: 12 }}>영수증 사진은 읽기 위해 미국 Anthropic으로 보내지고, 키프에는 저장되지 않아요.</p>
    </div>
  );
}

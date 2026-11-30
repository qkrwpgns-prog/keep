import { useEffect, useRef, useState } from 'react';
import { speechErrorText } from '../lib/voiceText';

// 브라우저 내장 음성 인식(Web Speech API). 크롬·사파리 등에서 동작하고, 지원하지 않으면 버튼 대신 안내만 보인다.
type Rec = {
  lang: string; continuous: boolean; interimResults: boolean;
  start(): void; stop(): void; abort(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};
type RecCtor = new () => Rec;
const getRec = (): RecCtor | null => {
  const w = window as unknown as { SpeechRecognition?: RecCtor; webkitSpeechRecognition?: RecCtor };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
};
export const speechSupported = () => typeof window !== 'undefined' && !!getRec();

/** 말하면 받아 적어 onText(문장)로 넘긴다. 한 번 누르면 듣기, 다시 누르면 멈춤 */
export function VoiceInput({ onText, onError }: { onText: (t: string) => void; onError: (msg: string) => void }) {
  const [on, setOn] = useState(false);
  const [partial, setPartial] = useState('');
  const rec = useRef<Rec | null>(null);
  useEffect(() => () => rec.current?.abort(), []);

  if (!speechSupported()) {
    return <p className="faint" style={{ marginTop: 6 }}>이 브라우저는 음성 입력을 지원하지 않아요. 키보드의 🎤 버튼으로 받아쓰기를 하거나, 크롬·사파리에서 열어 주세요.</p>;
  }

  const start = () => {
    const R = getRec()!;
    const r = new R();
    r.lang = 'ko-KR'; r.continuous = true; r.interimResults = true;
    r.onresult = (e) => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) onText(res[0].transcript); else interim += res[0].transcript;
      }
      setPartial(interim);
    };
    r.onerror = (e) => { const m = speechErrorText(e.error); if (m) onError(m); };
    r.onend = () => { setOn(false); setPartial(''); rec.current = null; };
    rec.current = r;
    try { r.start(); setOn(true); } catch { onError('음성 인식을 시작하지 못했어요. 잠시 후 다시 눌러 주세요.'); }
  };
  const stop = () => rec.current?.stop();

  return (
    <div className="voice">
      <button type="button" className={'btn small' + (on ? ' seal' : '')} aria-pressed={on} onClick={on ? stop : start}>
        {on ? <><span className="rec-dot" aria-hidden="true" /> 듣는 중 · 멈추기</> : '🎤 말로 입력'}
      </button>
      <span className="faint" aria-live="polite" style={{ fontSize: 12.5 }}>
        {on ? (partial || '예: “민수한테 30만 원 빌려줬고 다음 달 15일까지 갚기로 했어”') : '누가·얼마·언제까지를 말하면 받아 적어요.'}
      </span>
    </div>
  );
}

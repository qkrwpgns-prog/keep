// 상대방이 먼저 요청하기: #/ask(요청 만들기·내 요청 목록), #/r/코드(받은 요청 보기·수락·거절)
import { useEffect, useState } from 'react';
import { TPL, type TemplateKey } from '@domain/templates.ts';
import { korDate } from '@domain/dates.ts';
import { won } from '@domain/korean.ts';
import { emptyFields } from '@domain/types.ts';
import { action, ApiError, askPreview, type AskPreview } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useToast } from '../lib/toast';
import { go } from '../lib/router';
import { supabase, BASE_URL } from '../lib/supabase';
import { newDraft, saveDraft } from '../lib/draft';
import { qrSVG } from '../lib/qr';
import { copyText, shareText } from '../lib/share';
import { LoginForm } from '../components/LoginSheet';

const ASK_TPLS: TemplateKey[] = ['loan', 'lend', 'pledge', 'team'];
const ASK_LABEL: Record<string, string> = { loan: '돈 빌리기', lend: '물건 빌리기', pledge: '약속하기', team: '역할 맡기' };
const STATUS_TEXT: Record<string, string> = { open: '답을 기다려요', used: '증서가 만들어졌어요', declined: '거절됐어요', cancelled: '취소했어요' };
export const askUrl = (code: string) => `${BASE_URL}#/r/${code}`;

const what = (tpl: string, f: Record<string, unknown>) => {
  const k = TPL[tpl as TemplateKey]?.kind;
  return k === 'money' ? won(f.amount as number) : k === 'item' ? String(f.item || '') : String(f.task || '');
};

/** #/ask: 요청 만들기 + 내 요청 */
export function AskNew() {
  const auth = useAuth();
  const toast = useToast();
  const [tpl, setTpl] = useState<TemplateKey>('loan');
  const [f, setF] = useState({ bName: '', aName: '', amount: '', item: '', task: '', deadline: '', method: '', title: '' });
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState<string | null>(null);
  const [mine, setMine] = useState<{ code: string; template: string; fields: Record<string, unknown>; status: string; created_at: string }[]>([]);
  useEffect(() => { if (auth.profile?.display_name && !f.bName) setF((x) => ({ ...x, bName: auth.profile!.display_name || '' })); }, [auth.profile, f.bName]);
  useEffect(() => {
    if (!auth.userId) return;
    supabase.from('asks').select('code, template, fields, status, created_at').order('created_at', { ascending: false }).limit(20).then(({ data }) => setMine((data || []) as typeof mine));
  }, [auth.userId, made]);
  const T = TPL[tpl];
  const up = (k: keyof typeof f, v: string) => setF((x) => ({ ...x, [k]: v }));

  if (!auth.userId) {
    return (<>
      <h1>먼저 요청하기</h1>
      <div className="card"><p className="muted">돈이나 물건을 빌리는 쪽, 일을 맡는 쪽이 먼저 약속 내용을 정리해 보낼 수 있어요. 요청하려면 이메일로 로그인해 주세요.</p><LoginForm /></div>
    </>);
  }
  if (made) {
    const url = askUrl(made);
    const msg = `[키프] ${f.bName}님이 '${f.title || T.name}' 약속증서를 요청했어요. 내용을 보고 수락해 주세요 👉 ${url}`;
    return (<>
      <h1>요청을 만들었어요</h1>
      <div className="card seal">
        <p className="muted">상대에게 링크를 보내 주세요. 상대가 수락하면 증서가 만들어지고, 이 계정 이메일로 로그인해 서명하면 확정돼요.</p>
        <div className="qrbig" dangerouslySetInnerHTML={{ __html: qrSVG(url, 'M') }} />
        <div className="linkrow"><span className="grow">{url.replace(/^https:\/\//, '')}</span></div>
        <div className="row" style={{ marginTop: 10 }}>
          <button className="btn kakao grow" onClick={async () => { const r = await shareText(msg); if (r === 'copied') toast('복사했어요. 카톡에 붙여넣어 보내세요.'); }}>카톡 등으로 보내기</button>
          <button className="btn" onClick={async () => toast((await copyText(msg)) ? '복사했어요.' : '복사가 막혀 있어요.')}>링크 복사</button>
        </div>
      </div>
      <button className="btn block" onClick={() => { setMade(null); setF((x) => ({ ...x, amount: '', item: '', task: '', title: '' })); setNote(''); }}>요청 하나 더 만들기</button>
    </>);
  }
  return (
    <>
      <h1>먼저 요청하기</h1>
      <p className="muted">빌리는 쪽·맡는 쪽이 내용을 먼저 정리해 보내요. 상대가 수락하면 상대가 작성자로 서명하고, 내가 이어서 서명해요.</p>
      <div className="card">
        <label className="f">어떤 약속인가요</label>
        <div className="chips">{ASK_TPLS.map((k) => <button key={k} className={'chip' + (tpl === k ? ' on' : '')} onClick={() => setTpl(k)}>{ASK_LABEL[k]}</button>)}</div>
        <label className="f" htmlFor="ask-b">내 이름 ({T.b})<em>*</em></label>
        <input id="ask-b" className="i" value={f.bName} maxLength={40} onChange={(e) => up('bName', e.target.value)} />
        <label className="f" htmlFor="ask-a">상대 이름 ({T.a})</label>
        <input id="ask-a" className="i" value={f.aName} maxLength={40} onChange={(e) => up('aName', e.target.value)} placeholder="비워도 돼요. 상대가 수락할 때 채워요" />
        {T.kind === 'money' && (<><label className="f" htmlFor="ask-amt">{T.what} (원)<em>*</em></label><input id="ask-amt" className="i" inputMode="numeric" value={f.amount} onChange={(e) => up('amount', e.target.value.replace(/[^\d]/g, ''))} placeholder="300000" /></>)}
        {T.kind === 'item' && (<><label className="f" htmlFor="ask-item">{T.what}<em>*</em></label><input id="ask-item" className="i" value={f.item} maxLength={200} onChange={(e) => up('item', e.target.value)} placeholder="예: 닌텐도 스위치" /></>)}
        {T.kind === 'task' && (<><label className="f" htmlFor="ask-task">{T.what}<em>*</em></label><textarea id="ask-task" className="i" value={f.task} maxLength={500} onChange={(e) => up('task', e.target.value)} placeholder="예: 발표 자료 5~8장" /></>)}
        <div className="two">
          <div><label className="f" htmlFor="ask-due">{T.due}</label><input id="ask-due" className="i" type="date" value={f.deadline} onChange={(e) => up('deadline', e.target.value)} /></div>
          <div><label className="f" htmlFor="ask-how">{T.how}</label><input id="ask-how" className="i" value={f.method} maxLength={100} onChange={(e) => up('method', e.target.value)} placeholder="계좌이체" /></div>
        </div>
        <label className="f" htmlFor="ask-title">제목</label>
        <input id="ask-title" className="i" value={f.title} maxLength={80} onChange={(e) => up('title', e.target.value)} placeholder="예: 월세 30만원" />
        <label className="f" htmlFor="ask-note">상대에게 한마디 (선택)</label>
        <input id="ask-note" className="i" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder="예: 다음 달 알바비 들어오면 바로 갚을게" />
        <button className="btn seal block" style={{ marginTop: 12 }} disabled={busy} onClick={async () => {
          setBusy(true);
          try { const r = await action<{ code: string }>({ action: 'ask_create', tpl, fields: f, note }); setMade(r.code); }
          catch (e) { toast(e instanceof ApiError ? e.message : '요청을 만들지 못했어요.'); }
          finally { setBusy(false); }
        }}>{busy ? <span className="spin" /> : '요청 만들기'}</button>
      </div>
      {mine.length > 0 && (
        <div className="card flat">
          <h3 style={{ marginTop: 0 }}>내가 보낸 요청</h3>
          <div className="list">
            {mine.map((m) => (
              <button key={m.code} className="item" onClick={() => go('/r/' + m.code)}>
                <div className="row between"><span className="t">{String(m.fields.title || '') || TPL[m.template as TemplateKey]?.name}</span><span className={'pill ' + (m.status === 'used' ? 'ok' : m.status === 'open' ? 'blue' : '')}>{STATUS_TEXT[m.status]}</span></div>
                <div className="s">{what(m.template, m.fields)}{m.fields.deadline ? ` · ${korDate(String(m.fields.deadline))}` : ''}</div>
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

/** #/r/코드: 받은 요청(또는 내 요청) 보기 */
export function AskView({ code }: { code: string }) {
  const auth = useAuth();
  const toast = useToast();
  const [a, setA] = useState<AskPreview | null>(null);
  const [err, setErr] = useState('');
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const load = () => askPreview(code).then(setA).catch((e) => setErr(e instanceof ApiError ? e.message : '요청을 불러오지 못했어요.'));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [code, auth.userId]);
  if (err) return <div className="card warn" style={{ marginTop: 20 }}><h2>요청을 열 수 없어요</h2><p className="muted">{err}</p><button className="btn block" onClick={() => go('/')}>홈으로</button></div>;
  if (!a) return <div className="empty"><span className="spin" /></div>;
  const T = TPL[a.tpl as TemplateKey];
  const f = a.fields;
  const rows: [string, string][] = [
    [T.what, what(a.tpl, f)], [T.due, f.deadline ? korDate(String(f.deadline)) : '상대와 정해요'], [T.how, String(f.method || '-')],
  ];
  const accept = () => {
    saveDraft({
      ...newDraft(), step: 2, tpl: a.tpl as TemplateKey, inputMode: 'manual', myName: auth.profile?.display_name || String(f.aName || ''), askCode: a.code,
      f: { ...emptyFields(), title: String(f.title || ''), aName: auth.profile?.display_name || String(f.aName || ''), bName: String(f.bName || ''), amount: f.amount ? String(f.amount) : '', item: String(f.item || ''), task: String(f.task || ''), deadline: String(f.deadline || ''), method: String(f.method || ''), penalty: String(f.penalty || '') },
    });
    go('/new');
  };
  return (
    <>
      <div className="card seal" style={{ marginTop: 16 }}>
        <div className="row between"><span className="pill">{T.name}</span><span className={'pill ' + (a.status === 'used' ? 'ok' : a.status === 'open' ? 'blue' : '')}>{STATUS_TEXT[a.status]}</span></div>
        <h2 style={{ marginTop: 10 }}>{a.mine ? '내가 보낸 요청' : `${f.bName}님이 약속증서를 요청했어요`}</h2>
        <p className="muted" style={{ marginTop: 0 }}>{String(f.title || '')}</p>
        {rows.map(([k, v]) => <div key={k} className="row between" style={{ padding: '6px 0', borderTop: '1px solid var(--line)' }}><span className="muted">{k}</span><b>{v}</b></div>)}
        {a.note && <div className="quote" style={{ marginTop: 8 }}>{a.note}</div>}
      </div>
      {a.mine ? (
        <div className="card">
          {a.status === 'open' && <>
            <p className="muted">상대가 아직 답하지 않았어요. 링크를 다시 보내거나 취소할 수 있어요.</p>
            <div className="row">
              <button className="btn grow" onClick={async () => toast((await copyText(askUrl(a.code))) ? '링크를 복사했어요.' : '복사가 막혀 있어요.')}>링크 복사</button>
              <button className="btn ghost" disabled={busy} onClick={async () => { setBusy(true); try { await action({ action: 'ask_cancel', code: a.code }); toast('요청을 취소했어요.'); await load(); } catch (e) { toast(e instanceof ApiError ? e.message : '취소하지 못했어요.'); } finally { setBusy(false); } }}>요청 취소</button>
            </div>
          </>}
          {a.status === 'used' && a.promiseCode && <button className="btn seal block" onClick={() => go('/p/' + a.promiseCode)}>만들어진 증서 보고 서명하기</button>}
          {(a.status === 'declined' || a.status === 'cancelled') && <button className="btn block" onClick={() => go('/ask')}>새 요청 만들기</button>}
        </div>
      ) : a.status !== 'open' ? (
        <div className="card flat"><p className="muted" style={{ margin: 0 }}>이미 처리된 요청이에요.</p></div>
      ) : !auth.userId ? (
        <div className="card"><p className="muted">수락하거나 거절하려면 이메일로 로그인해 주세요. 수락하면 내가 작성자로 서명하고, {String(f.bName || "")}님이 이어서 서명해요.</p><LoginForm /></div>
      ) : (
        <div className="card">
          <p className="muted">수락하면 이 내용으로 증서 쓰기 화면이 열려요. 고칠 곳을 고친 뒤 내가 서명하면, 요청한 사람의 이메일로만 서명할 수 있게 보내져요.</p>
          {!declining ? (
            <div className="row">
              <button className="btn" onClick={() => setDeclining(true)}>거절</button>
              <button className="btn seal grow" onClick={accept}>수락하고 증서 쓰기</button>
            </div>
          ) : (<>
            <label className="f" htmlFor="ask-reason">거절 사유 (선택, 상대에게 전해져요)</label>
            <input id="ask-reason" className="i" value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} placeholder="예: 이번 달은 어려워" />
            <div className="row" style={{ marginTop: 8 }}>
              <button className="btn" onClick={() => setDeclining(false)}>취소</button>
              <button className="btn seal grow" disabled={busy} onClick={async () => { setBusy(true); try { await action({ action: 'ask_decline', code: a.code, reason }); toast('거절했어요. 상대에게 알렸어요.'); await load(); } catch (e) { toast(e instanceof ApiError ? e.message : '처리하지 못했어요.'); } finally { setBusy(false); } }}>거절 보내기</button>
            </div>
          </>)}
        </div>
      )}
    </>
  );
}

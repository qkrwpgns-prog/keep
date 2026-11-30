import { useEffect, useMemo, useState } from 'react';
import { TPL, TEMPLATE_KEYS, isTemplateKey, type TemplateKey } from '@domain/templates.ts';
import { EXAMPLES } from '@domain/examples.ts';
import { splitShares } from '@domain/ledger.ts';
import { won } from '@domain/korean.ts';
import { ruleCheck, ruleExtract } from '@domain/rules.ts';
import { hangulAmount } from '@domain/korean.ts';
import { addDays, isYmd, korDate, kstToday } from '@domain/dates.ts';
import { describeRepeat, repeatError, repeatPlan } from '@domain/repeat.ts';
import { checkRates, parseRate, MAX_INTEREST_RATE } from '@domain/guardrails.ts';
import type { CertDoc } from '@domain/certificate.ts';
import { Certificate } from '../components/Certificate';
import { SignaturePad, signaturePayload } from '../components/SignaturePad';
import { LoginSheet } from '../components/LoginSheet';
import { clearDraft, loadDraft, newDraft, saveDraft, type Draft } from '../lib/draft';
import { action, ai, aiReasonText, ApiError, loadDetail } from '../lib/api';
import { AiBadge } from '../components/AiBadge';
import { VoiceInput } from '../components/VoiceInput';
import { ReceiptScan } from '../components/ReceiptScan';
import { appendSpoken } from '../lib/voiceText';
import { shrinkImage, type ImageData64 } from '../lib/image';
import { useAuth } from '../lib/auth';
import { useToast } from '../lib/toast';
import { go } from '../lib/router';

const num = (s: string) => Number(String(s).replace(/[^\d]/g, '')) || 0;

export function NewPromise({ editCode }: { editCode?: string }) {
  const auth = useAuth();
  const toast = useToast();
  const [d, setD] = useState<Draft>(() => loadDraft());
  const [login, setLogin] = useState(false);
  const [busy, setBusy] = useState(false);
  /** 이름 입력 서명(null이면 손글씨) */
  const [typedSig, setTypedSig] = useState<string | null>(null);
  const [signAfterLogin, setSignAfterLogin] = useState(false);
  const [shot, setShot] = useState<ImageData64 | null>(null);
  const [extracting, setExtracting] = useState(false);
  const up = (patch: Partial<Draft>) => setD((x) => ({ ...x, ...patch }));
  const upF = (k: keyof Draft['f'], v: string) => setD((x) => ({ ...x, f: { ...x.f, [k]: v } }));

  useEffect(() => { saveDraft(d); }, [d]);
  useEffect(() => {
    if (!editCode && d.editId) setD(newDraft());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editCode]);
  const restart = () => { setShot(null); setD(newDraft()); window.scrollTo(0, 0); if (editCode) go('/new'); };
  const restartBtn = <button className="btn small ghost" onClick={restart}>처음부터</button>;

  // 수정 모드: 서버의 최신 내용으로 채움
  useEffect(() => {
    if (!editCode || !auth.userId) return;
    if (d.editId && d.step > 1 && d.f.title) return; // 이미 편집 중(로그인 복귀 등)
    loadDetail(editCode, auth.userId).then((det) => {
      if (!det || det.myRole !== 'A') { toast('수정할 수 없는 약속이에요.'); go('/'); return; }
      const p = det.doc;
      setD({
        ...newDraft(), step: 2, tpl: p.tpl, inputMode: 'manual', myName: p.aName, editId: p.id, editVersion: p.version,
        f: { title: p.title, aName: p.aName, bName: p.bName, amount: p.amount ? String(p.amount) : '', interestRate: p.interestRate != null ? String(p.interestRate) : '', lateInterestRate: p.lateInterestRate != null ? String(p.lateInterestRate) : '', repayAccount: p.repayAccount, item: p.item, task: p.task, deadline: p.deadline, method: p.method, penalty: p.penalty, memo: p.memo, bEmail: det.parties.find((x) => x.role === 'B')?.expected_email || '' },
        questions: det.reviseNote ? ['상대의 요청: ' + det.reviseNote] : [],
        repeat: describeRepeat(p.installments) ? { on: true, every: p.installments[1].date === addDays(p.installments[0].date, 7) ? 'week' : 'month', count: String(p.installments.length), per: String(p.installments[0].amount), first: p.installments[0].date } : undefined,
      });
    }).catch(() => toast('약속을 불러오지 못했어요.'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editCode, auth.userId]);

  const T = TPL[d.tpl];
  // 여러 명 정산(경비 정산 템플릿)
  const g = d.group && d.tpl === 'split' && d.group.on ? d.group : null;
  const members = g ? g.members.split(/[\n,，、]+/).map((x) => x.trim()).filter(Boolean) : [];
  const shares = g ? splitShares(num(g.total), members.length, g.includeSelf) : { each: [], mine: 0 };
  const upG = (patch: Partial<NonNullable<Draft['group']>>) => setD((x) => ({ ...x, group: { on: true, members: '', total: '', includeSelf: true, ...x.group, ...patch } }));
  const kind = T.kind;
  // 반복 약속: 켜면 금액·기한은 규칙에서 계산
  const rp = d.repeat?.on && kind === 'money' && !g ? d.repeat : null;
  const rpRule = rp ? { every: rp.every, count: num(rp.count), per: num(rp.per), first: rp.first } : null;
  const rpErr = rpRule ? repeatError(rpRule, kstToday()) : null;
  const rpPlan = rpRule && !rpErr ? repeatPlan(rpRule) : [];
  const upR = (patch: Partial<NonNullable<Draft['repeat']>>) => setD((x) => ({ ...x, repeat: { on: true, every: 'month', count: '6', per: '', first: addDays(kstToday(), 7), ...x.repeat, ...patch } }));
  const effAmount = rpPlan.length ? rpRule!.per * rpRule!.count : num(d.f.amount);
  const effDeadline = rpPlan.length ? rpPlan[rpPlan.length - 1].date : d.f.deadline;
  const rateCheck = useMemo(() => checkRates({ amount: effAmount || null, interestRate: d.tpl === 'loan' ? parseRate(d.f.interestRate) : null, lateInterestRate: d.tpl === 'loan' ? parseRate(d.f.lateInterestRate) : null }), [effAmount, d.f.interestRate, d.f.lateInterestRate, d.tpl]);

  const certDoc: CertDoc = {
    code: '(서명 후 발급)', tpl: d.tpl, title: g ? `${d.f.title || '경비 정산'} · ${members[0] || ''}` : d.f.title, aName: d.f.aName, bName: g ? members[0] || '(멤버)' : d.f.bName,
    amount: g ? shares.each[0] || null : kind === 'money' ? effAmount || null : null,
    interestRate: d.tpl === 'loan' ? parseRate(d.f.interestRate) : null,
    lateInterestRate: d.tpl === 'loan' ? parseRate(d.f.lateInterestRate) : null,
    repayAccount: kind === 'money' ? d.f.repayAccount : '', item: kind === 'item' ? d.f.item : '', task: kind === 'task' ? d.f.task : '',
    deadline: effDeadline, method: d.f.method, penalty: d.f.penalty, memo: d.f.memo, installments: rpPlan, amendments: [], sigA: null, sigB: null, createdAt: new Date().toISOString(),
  };

  const bar = <div className="steps">{[1, 2, 3].map((i) => <div key={i} className={i <= d.step ? 'on' : ''} />)}</div>;

  interface AiExtract { template: TemplateKey; title: string; aName: string; bName: string; amount: number | null; item: string; task: string; deadline: string; method: string; penalty: string; questions: string[]; quote: string }
  const extract = async () => {
    const f = { ...d.f };
    let quote = '';
    // 로그인했으면 AI로 정리(대화 글·캡처), 안 되면 규칙 기반으로 이어서
    if (d.inputMode === 'text' && auth.userId) {
      setExtracting(true);
      const r = await ai<AiExtract>({ action: 'extract', text: d.raw, image: shot ? { mediaType: shot.mediaType, data: shot.data } : undefined, myName: d.myName, tpl: d.tpl });
      setExtracting(false);
      const filled = r.ai && !!(r.data.bName || r.data.amount || r.data.item || r.data.task || r.data.deadline);
      if (r.ai && filled) {
        const x = r.data;
        const tpl = isTemplateKey(x.template) ? x.template : d.tpl;
        // AI가 비워 둔 칸은 규칙 기반 결과로 채운다
        const rr = d.raw.trim() ? ruleExtract({ raw: d.raw, tpl, myName: d.myName }, kstToday()) : null;
        const nf = {
          ...f,
          title: x.title || rr?.title || f.title, aName: d.myName || x.aName || rr?.aName || f.aName, bName: x.bName || rr?.bName || f.bName,
          amount: x.amount ? String(x.amount) : rr?.amount ? String(rr.amount) : f.amount, item: x.item || rr?.item || f.item, task: x.task || rr?.task || f.task,
          deadline: x.deadline || rr?.deadline || f.deadline, method: x.method || rr?.method || f.method, penalty: x.penalty || rr?.penalty || f.penalty,
        };
        const qs = x.questions.length ? x.questions : ruleCheck(nf, tpl);
        up({ tpl, f: nf, quote: x.quote, questions: qs.slice(0, 4), step: 2, aiFilled: true });
        window.scrollTo(0, 0);
        return;
      }
      toast(r.ai ? 'AI가 약속 내용을 찾지 못해 기본 방식으로 채웠어요.' : aiReasonText(r.reason));
      if (!d.raw.trim()) { toast('캡처는 AI로만 읽을 수 있어요. 대화를 글로 붙여넣거나 직접 입력해 주세요.', 5000); return; }
    }
    if (d.inputMode === 'text') {
      const r = ruleExtract({ raw: d.raw, tpl: d.tpl, myName: d.myName }, kstToday());
      f.title = r.title || f.title; f.aName = d.myName || r.aName || f.aName; f.bName = r.bName || f.bName;
      f.amount = r.amount ? String(r.amount) : f.amount; f.item = r.item || f.item; f.task = r.task || f.task;
      f.deadline = r.deadline || f.deadline; f.method = r.method || f.method; f.penalty = r.penalty || f.penalty; quote = r.quote;
    } else f.aName ||= d.myName;
    up({ f, quote, questions: ruleCheck(f, d.tpl), step: 2, aiFilled: false });
    window.scrollTo(0, 0);
  };

  const to3 = () => {
    const f = d.f, miss: string[] = [];
    if (!f.aName.trim()) miss.push('내 이름');
    if (g) {
      if (!members.length) miss.push('정산할 사람');
      if (!(num(g.total) > 0)) miss.push('총액');
      if (members.length > 20) return toast('한 번에 20명까지 만들 수 있어요.');
      if (new Set(members).size !== members.length) return toast('같은 이름이 두 번 있어요.');
      if (!isYmd(f.deadline)) miss.push('기한');
      if (miss.length) return toast(miss.join(', ') + '을(를) 채워 주세요.');
      up({ step: 3 });
      window.scrollTo(0, 0);
      return;
    }
    if (!f.bName.trim()) miss.push('상대 이름');
    if (rp) { if (rpErr) return toast(rpErr); }
    else {
      if (!isYmd(f.deadline)) miss.push('기한');
      if (kind === 'money' && !(num(f.amount) > 0)) miss.push('금액');
    }
    if (kind === 'item' && !f.item.trim()) miss.push('물건');
    if (kind === 'task' && !f.task.trim()) miss.push('약속 내용');
    if (miss.length) return toast(miss.join(', ') + '을(를) 채워 주세요.');
    if (!rateCheck.ok) return toast(rateCheck.error!);
    up({ step: 3 });
    window.scrollTo(0, 0);
  };

  const sign = async () => {
    const p = signaturePayload(d.strokes, typedSig, d.f.aName.trim());
    if ('error' in p) return toast(p.error);
    const sv = p.sig;
    if (!d.agree) return toast('내용 확인에 체크해 주세요.');
    if (!auth.userId) { setSignAfterLogin(true); setLogin(true); return; }
    setBusy(true);
    try {
      if (g) {
        const r = await action<{ groupId: string }>({ action: 'group_create', total: g.total, members, includeSelf: g.includeSelf, fields: { ...d.f, aName: d.f.aName.trim() }, signature: sv, agree: true });
        clearDraft();
        toast(`${members.length}명에게 보낼 정산 확인서를 만들었어요. 한 명씩 링크를 보내 주세요.`, 5000);
        go('/group/' + r.groupId);
        return;
      }
      const body = { tpl: d.tpl, fields: { ...d.f, aName: d.f.aName.trim(), bName: d.f.bName.trim() }, bEmail: (d.f.bEmail || '').trim(), signature: sv, agree: true, quote: d.quote, repeat: rpRule && !rpErr ? rpRule : null, askCode: d.askCode };
      let code: string;
      if (d.editId) {
        await action({ action: 'update', id: d.editId, version: d.editVersion, ...body });
        code = editCode!;
      } else {
        const r = await action<{ code: string; notice?: string }>({ action: 'create', ...body });
        code = r.code;
        if (r.notice) setTimeout(() => toast(r.notice!, 9000), 600);
      }
      clearDraft();
      toast('서명 완료! QR이나 링크를 상대에게 보내 주세요.');
      go('/p/' + code);
    } catch (e) {
      toast(e instanceof ApiError ? e.message : '서명하지 못했어요. 다시 시도해 주세요.');
    } finally {
      setBusy(false);
    }
  };

  // 코드 입력으로 로그인되면 바로 서명을 이어서 진행
  useEffect(() => {
    if (signAfterLogin && auth.userId) { setSignAfterLogin(false); setLogin(false); void sign(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signAfterLogin, auth.userId]);

  if (d.step === 1) {
    const can = d.inputMode === 'manual' || d.raw.trim().length > 4 || (!!shot && !!auth.userId);
    return (
      <>
        {bar}
        <div className="row between"><h1>어떤 약속인가요?</h1>{(d.raw || d.myName || shot) && restartBtn}</div>
        <div className="tpls">
          {TEMPLATE_KEYS.map((k) => <button key={k} className={'tpl ' + (d.tpl === k ? 'on' : '')} onClick={() => up({ tpl: k })}><b>{TPL[k].name}</b><span>{TPL[k].desc}</span></button>)}
        </div>
        <label className="f">내 이름 (작성자)</label>
        <input aria-label="내 이름 (작성자)" className="i" value={d.myName} onChange={(e) => up({ myName: e.target.value })} placeholder="실명을 적으면 증서에 그대로 들어가요" />
        <label className="f">입력 방식</label>
        <div className="seg">
          {([['text', '대화 붙여넣기'], ['manual', '직접 입력']] as const).map(([k, l]) => <button key={k} className={d.inputMode === k ? 'on' : ''} onClick={() => up({ inputMode: k })}>{l}</button>)}
        </div>
        {d.inputMode === 'text' ? (
          <>
            <label className="f">약속이 담긴 대화나 메모<em>*</em></label>
            <textarea aria-label="약속이 담긴 대화나 메모" className="i" value={d.raw} onChange={(e) => up({ raw: e.target.value })} placeholder={'카톡 대화를 그대로 붙여넣거나, 아래 🎤로 말해 보세요.\n예) 민수: 다음 달 15일에 30만원 계좌로 보낼게!'} />
            <VoiceInput onText={(t) => setD((x) => ({ ...x, raw: appendSpoken(x.raw, t, x.myName) }))} onError={(m) => toast(m, 5000)} />
            <div className="row between" style={{ marginTop: 6 }}>
              <span className="faint">{auth.userId ? 'AI가 금액·날짜·이름·방법을 찾아 빈칸을 채워요. 이때 대화·캡처가 AI 처리를 위해 미국 Anthropic으로 전송돼요.' : '금액·날짜·이름·방법을 찾아 빈칸을 채워요. 로그인하면 AI가 더 꼼꼼히 정리해요.'}</span>
            </div>
            <div className="chips" style={{ marginTop: 8 }}>
              <span className="faint" style={{ alignSelf: 'center' }}>예시</span>
              {EXAMPLES.map((e) => <button key={e.key} className="chip" onClick={() => up({ raw: e.text, myName: d.myName || e.myName, tpl: e.tpl })}>{e.label}</button>)}
            </div>
            <label className="f">카톡 캡처 (선택{auth.userId ? '' : ' · 로그인 후 AI로 읽어요'})</label>
            {shot ? (
              <div className="row"><img src={shot.preview} alt="올린 캡처" style={{ width: 72, height: 72, objectFit: 'cover', borderRadius: 10, border: '1px solid var(--line)' }} /><button className="btn small ghost" onClick={() => setShot(null)}>캡처 빼기</button></div>
            ) : (
              <label className="btn small">캡처 올리기<input type="file" accept="image/*" hidden onChange={async (e) => {
                const file = e.target.files?.[0]; e.target.value = '';
                if (!file) return;
                try { setShot(await shrinkImage(file)); } catch (err) { toast((err as Error).message); }
              }} /></label>
            )}
          </>
        ) : <p className="muted" style={{ marginTop: 12 }}>다음 단계에서 항목을 하나씩 직접 채워요.</p>}
        <div style={{ marginTop: 18 }}><button className="btn primary block" disabled={!can || extracting} onClick={extract}>{extracting ? <><span className="spin" /> AI가 정리하는 중…</> : d.inputMode === 'manual' ? '다음' : '증서 초안 만들기'}</button></div>
        {!auth.userId && <p className="faint" style={{ marginTop: 10 }}>로그인 없이 초안까지 쓸 수 있어요. 서명할 때 로그인해요.</p>}
      </>
    );
  }

  if (d.step === 2) {
    const f = d.f;
    return (
      <>
        {bar}
        <div className="row between"><h1>{d.editId ? '내용을 고쳐 주세요' : '내용을 확인해 주세요'}</h1>{!d.editId && restartBtn}</div>
        <p className="muted">{d.inputMode === 'text' && !d.editId ? '대화에서 찾은 내용이에요. 틀린 곳은 바로 고쳐 주세요.' : '빈칸을 채워 주세요.'}</p>
        {d.aiFilled && <AiBadge />}
        {d.quote && <div className="quote" style={{ marginTop: 8 }}>{d.quote}</div>}
        {!g && d.questions.length > 0 && <div className="card warn flat"><b>확인이 필요해요</b><div className="qs">{d.questions.map((q) => <div className="q" key={q}>{q}</div>)}</div></div>}
        <div className="card">
          <div className="seg" style={{ marginBottom: 6 }}>
            {TEMPLATE_KEYS.map((k) => <button key={k} className={d.tpl === k ? 'on' : ''} style={{ fontSize: 12 }} onClick={() => up({ tpl: k as TemplateKey })}>{TPL[k].name.replace(/ .*/, '')}</button>)}
          </div>
          <label className="f">제목</label>
          <input aria-label="제목" className="i" value={f.title} onChange={(e) => upF('title', e.target.value)} placeholder="예: 민수 월세 30만원" maxLength={80} />
          {d.tpl === 'split' && !d.editId && (
            <label className="check" style={{ marginBottom: 6 }}><input type="checkbox" checked={!!g} onChange={(e) => upG({ on: e.target.checked })} /> 여러 명에게 한 번에 (총액을 나눠 멤버별 확인서 만들기)</label>
          )}
          {g ? (<>
            <label className="f">{T.a} (나)<em>*</em></label>
            <input aria-label={`${T.a} (나)`} className="i" value={d.f.aName} onChange={(e) => upF('aName', e.target.value)} maxLength={40} />
            <label className="f">총액 (원)<em>*</em></label>
            <ReceiptScan loggedIn={!!auth.userId} onError={(m) => toast(m, 5000)} onRead={(r) => {
              upG({ total: String(r.total) });
              if (!d.f.title.trim() && r.store) upF('title', `${r.store} 정산`.slice(0, 80));
              toast(`총액 ${won(r.total)}을 채웠어요. 맞는지 확인해 주세요.`);
            }} />
            <input aria-label="총액 (원)" className="i" inputMode="numeric" value={g.total} onChange={(e) => upG({ total: e.target.value.replace(/[^\d]/g, '') })} placeholder="240000" />
            <label className="f">정산할 사람 (쉼표나 줄바꿈으로 구분, 최대 20명)<em>*</em></label>
            <textarea aria-label="정산할 사람 (쉼표나 줄바꿈으로 구분, 최대 20명)" className="i" style={{ minHeight: 70 }} value={g.members} onChange={(e) => upG({ members: e.target.value })} placeholder={'오태양, 김하늘, 최수빈'} />
            <label className="check"><input type="checkbox" checked={g.includeSelf} onChange={(e) => upG({ includeSelf: e.target.checked })} /> 나도 같이 나눠 내요 (내 몫 {won(shares.mine) || '-'})</label>
            {members.length > 0 && num(g.total) > 0 && <div className="quote" style={{ marginTop: 8 }}>{members.map((m, i) => `${m} ${won(shares.each[i])}`).join('\n')}</div>}
          </>) : (
          <div className="two">
            <div><label className="f">{T.a} (나)<em>*</em></label><input aria-label={`${T.a} (나)`} className="i" value={f.aName} onChange={(e) => upF('aName', e.target.value)} maxLength={40} /></div>
            <div><label className="f">{T.b} (상대)<em>*</em></label><input aria-label={`${T.b} (상대)`} className="i" value={f.bName} onChange={(e) => upF('bName', e.target.value)} maxLength={40} /></div>
          </div>
          )}
          {d.askCode && <div className="notice">📩 {d.f.bName}님의 요청으로 쓰는 증서예요. 서명해 보내면 요청한 사람의 이메일로만 서명할 수 있어요.</div>}
          {!g && !d.askCode && (<>
            <label className="f">상대 이메일 (선택)</label>
            <input aria-label="상대 이메일 (선택)" className="i" type="email" inputMode="email" value={f.bEmail || ''} onChange={(e) => upF('bEmail', e.target.value)} placeholder="적으면 이 이메일로 로그인한 사람만 서명할 수 있어요" maxLength={200} />
            <div className="faint" style={{ marginTop: 4 }}>링크가 단톡방 등에 잘못 퍼져도 다른 사람이 서명하지 못하게 막아요. 비워 두면 링크를 받은 사람이 서명해요.</div>
          </>)}
          {kind === 'money' && !g && (
            <label className="check" style={{ marginTop: 12 }}><input type="checkbox" checked={!!d.repeat?.on} onChange={(e) => (e.target.checked ? upR({ on: true }) : setD((x) => ({ ...x, repeat: x.repeat ? { ...x.repeat, on: false } : undefined })))} /> 매주·매달 같은 금액을 반복해서 {d.tpl === 'loan' ? '갚기' : '보내기'} (예: 월세 분담, 구독료 나눠 내기)</label>
          )}
          {rp && (
            <div className="card flat" style={{ margin: '8px 0 0' }}>
              <div className="seg" style={{ marginBottom: 8 }}>{([['month', '매달'], ['week', '매주']] as const).map(([k, t]) => <button key={k} type="button" className={rp.every === k ? 'on' : ''} onClick={() => upR({ every: k })}>{t}</button>)}</div>
              <div className="two">
                <div><label className="f">회당 금액 (원)<em>*</em></label><input aria-label="회당 금액 (원)" className="i" inputMode="numeric" value={rp.per} onChange={(e) => upR({ per: e.target.value.replace(/[^\d]/g, '') })} placeholder="50000" /></div>
                <div><label className="f">횟수<em>*</em></label><input aria-label="횟수" className="i" inputMode="numeric" value={rp.count} onChange={(e) => upR({ count: e.target.value.replace(/[^\d]/g, '').slice(0, 2) })} placeholder="6" /></div>
              </div>
              <label className="f">첫 날짜<em>*</em></label><input aria-label="첫 날짜" className="i" type="date" value={rp.first} onChange={(e) => upR({ first: e.target.value })} />
              {rpErr ? <div className="faint" style={{ marginTop: 6 }}>{rpErr}</div> : <div style={{ marginTop: 8 }}><b>{describeRepeat(rpPlan)}</b><div className="faint">총 {won(effAmount)} · 마지막 {korDate(effDeadline)} · 회차마다 3일 전·당일 알림</div></div>}
            </div>
          )}
          {kind === 'money' && !g && !rp && (
            <>
              <label className="f">{T.what} (원)<em>*</em></label>
              <input aria-label={`${T.what} (원)`} className="i" inputMode="numeric" value={f.amount} onChange={(e) => upF('amount', e.target.value.replace(/[^\d]/g, ''))} placeholder="300000" />
              {num(f.amount) > 0 && <div className="faint" style={{ marginTop: 4 }}>금 {hangulAmount(num(f.amount))}원정</div>}
            </>
          )}
          {kind === 'item' && (<><label className="f">{T.what}<em>*</em></label><input aria-label={`${T.what}`} className="i" value={f.item} onChange={(e) => upF('item', e.target.value)} placeholder="예: 닌텐도 스위치 OLED (케이스 포함)" maxLength={200} /></>)}
          {kind === 'task' && (<><label className="f">{T.what}<em>*</em></label><textarea aria-label={`${T.what}`} className="i" style={{ minHeight: 80 }} value={f.task} onChange={(e) => upF('task', e.target.value)} placeholder="예: 발표 자료 5~8장 작성 후 공유" maxLength={500} /></>)}
          {d.tpl === 'loan' && (
            <>
              <div className="two">
                <div><label className="f">이자 (연 %, 선택)</label><input aria-label="이자 (연 %, 선택)" className="i" inputMode="decimal" value={f.interestRate} onChange={(e) => upF('interestRate', e.target.value.replace(/[^\d.]/g, ''))} placeholder="없음" /></div>
                <div><label className="f">연체이자 (연 %, 선택)</label><input aria-label="연체이자 (연 %, 선택)" className="i" inputMode="decimal" value={f.lateInterestRate} onChange={(e) => upF('lateInterestRate', e.target.value.replace(/[^\d.]/g, ''))} placeholder="없음" /></div>
              </div>
              {!rateCheck.ok ? <div className="err">{rateCheck.error}</div> : rateCheck.notice ? <div className="notice">{rateCheck.notice}</div> : <div className="faint" style={{ marginTop: 4 }}>이자·연체이자는 이자제한법에 따라 연 {MAX_INTEREST_RATE}%까지만 적을 수 있어요.</div>}
            </>
          )}
          <div className="two">
            {rp ? <div><label className="f">{T.due}</label><div className="i" style={{ display: 'flex', alignItems: 'center' }}>{rpPlan.length ? korDate(effDeadline) : '-'}</div></div>
              : <div><label className="f">{T.due}<em>*</em></label><input aria-label={`${T.due}`} className="i" type="date" value={f.deadline} onChange={(e) => upF('deadline', e.target.value)} /></div>}
            <div><label className="f">{T.how}</label><input aria-label={`${T.how}`} className="i" value={f.method} onChange={(e) => upF('method', e.target.value)} placeholder="계좌이체" maxLength={100} /></div>
          </div>
          {kind === 'money' && (<><label className="f">받을 계좌 (선택)</label><input aria-label="받을 계좌 (선택)" className="i" value={f.repayAccount} onChange={(e) => upF('repayAccount', e.target.value)} placeholder="예: 국민 123-456-789012" maxLength={80} /><div className="faint" style={{ marginTop: 4 }}>증서와 화면에는 가운데 숫자를 가려서 보여줘요.</div></>)}
          <label className="f">어겼을 때 (선택)</label>
          <input aria-label="어겼을 때 (선택)" className="i" value={f.penalty} onChange={(e) => upF('penalty', e.target.value)} placeholder="예: 늦으면 밥 한 번 사기" maxLength={200} />
          <label className="f">특약·메모 (선택)</label>
          <input aria-label="특약·메모 (선택)" className="i" value={f.memo} onChange={(e) => upF('memo', e.target.value)} maxLength={500} />
        </div>
        <div className="row">
          {!d.editId && <button className="btn" onClick={() => up({ step: 1 })}>이전</button>}
          <button className="btn" onClick={() => { const q = ruleCheck(rp ? { ...d.f, amount: String(effAmount || ''), deadline: effDeadline } : d.f, d.tpl); up({ questions: q }); if (!q.length) toast('빠진 곳이 없어요 👍'); }}>빈칸 점검</button>
          <button className="btn primary grow" onClick={to3}>서명하러 가기</button>
        </div>
      </>
    );
  }

  return (
    <>
      {bar}
      <div className="row between"><h1>확인하고 서명해요</h1>{!d.editId && restartBtn}</div>
      <p className="muted">{g ? `서명 한 번으로 ${members.length}명 각각의 경비 정산 확인서가 만들어져요. 아래는 ${members[0]}님 것의 미리보기예요.` : '서명하면 상대에게 보낼 QR·링크가 생겨요. 상대도 확인·서명해야 증서가 확정돼요.'}</p>
      {g && <div className="quote" style={{ margin: '8px 0' }}>{members.map((m, i) => `${m} ${won(shares.each[i])}`).join('\n')}{g.includeSelf ? `\n(내 몫 ${won(shares.mine)})` : ''}</div>}
      <Certificate doc={certDoc} revealAccount />
      <div className="card">
        <h3>작성자 서명 · {d.f.aName}</h3>
        {typedSig == null && <label className="f">손글씨 서명</label>}
        <SignaturePad value={d.strokes} onChange={(s) => up({ strokes: s })} typed={typedSig} onTyped={setTypedSig} name={d.f.aName.trim()} />
        <label className="check"><input type="checkbox" checked={d.agree} onChange={(e) => up({ agree: e.target.checked })} /> 위 내용을 확인했고, 본인이 직접 서명합니다. <a href="#/terms" onClick={(e) => e.stopPropagation()}>이용약관</a>에 동의합니다.</label>
        <p className="faint" style={{ marginTop: 8 }}>서명할 때 로그인한 계정, 서명 시각, 접속 IP·기기 정보가 증거로 함께 기록돼요.</p>
        {!auth.userId && <div className="notice">서명하려면 이메일 코드로 로그인해야 해요. 쓰던 내용과 서명은 그대로 남아요.</div>}
      </div>
      <div className="row">
        <button className="btn" onClick={() => up({ step: 2 })}>이전</button>
        <button className="btn seal grow" disabled={busy} onClick={sign}>{busy ? <span className="spin" /> : auth.userId ? (d.editId ? '다시 서명하고 보내기' : g ? `서명하고 ${members.length}명 확인서 만들기` : '서명하고 QR 만들기') : '로그인하고 서명하기'}</button>
      </div>
      {login && <LoginSheet reason="서명은 본인 확인을 위해 로그인한 뒤에 할 수 있어요. 로그인하면 바로 서명이 이어져요." onClose={() => setLogin(false)} />}
    </>
  );
}

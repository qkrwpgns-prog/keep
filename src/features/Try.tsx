// 로그인 없이 1분 체험: 예시 대화 → 증서 → 상대 화면 → 기한 뒤 재촉까지 이 기기 안에서만 보여 준다(서버에 아무것도 저장하지 않음)
import { useMemo, useState } from 'react';
import { EXAMPLES } from '@domain/examples.ts';
import { ruleExtract } from '@domain/rules.ts';
import { STAGES, TPL } from '@domain/templates.ts';
import { addDays, korDate, kstToday } from '@domain/dates.ts';
import { nudgeBank } from '@domain/nudge.ts';
import { subjectText } from '@domain/progress.ts';
import type { CertDoc } from '@domain/certificate.ts';
import { Certificate } from '../components/Certificate';
import { newDraft, saveDraft } from '../lib/draft';
import { go } from '../lib/router';

const STEP_NAMES = ['대화', '증서', '상대 화면', '기한 후'];

export function Try() {
  const [step, setStep] = useState(0);
  const [key, setKey] = useState(EXAMPLES[0].key);
  const ex = EXAMPLES.find((e) => e.key === key) || EXAMPLES[0];
  const today = kstToday();
  const r = useMemo(() => ruleExtract({ raw: ex.text, tpl: ex.tpl, myName: ex.myName }, today), [ex, today]);
  const T = TPL[ex.tpl];
  const deadline = r.deadline || addDays(today, 7);
  const doc: CertDoc = {
    code: '체험', tpl: ex.tpl, title: r.title || ex.label, aName: ex.myName, bName: r.bName || '상대방',
    amount: T.kind === 'money' ? r.amount || 100000 : null, interestRate: null, lateInterestRate: null, repayAccount: '',
    item: T.kind === 'item' ? r.item || '물건' : '', task: T.kind === 'task' ? r.task || '맡은 일' : '',
    deadline, method: r.method || '', penalty: r.penalty || '', memo: '', installments: [], amendments: [], sigA: null, sigB: null, createdAt: new Date().toISOString(),
  };
  const subj = subjectText(doc);
  const n3 = nudgeBank(doc, 3, 2, '친구', addDays(deadline, 3))[0]?.text || '';
  const n4 = nudgeBank(doc, 4, 3, '친구', addDays(deadline, 7))[0]?.text || '';
  const timeline = [
    { s: STAGES[0], who: `키프 → ${doc.bName}님(자동)`, text: `'${doc.title}' 약속이 3일 남았어요. ${korDate(deadline)}까지 약속한 ${subj} 건을 확인해 주세요.` },
    { s: STAGES[1], who: `키프 → ${doc.bName}님(자동)`, text: `오늘이 '${doc.title}' 약속 날이에요. 지켰다면 키프에서 신고해 주세요.` },
    { s: STAGES[2], who: `${doc.aName}님이 골라서 보냄`, text: n3 },
    { s: STAGES[3], who: `${doc.aName}님이 골라서 보냄`, text: n4 },
    { s: STAGES[4], who: `${doc.aName}님이 확인 후 보냄`, text: '이행 촉구서(약속 내용·경과·요청 사항을 정리한 공식 안내문, 법률 자문 아님)' },
  ];
  const start = () => {
    saveDraft({ ...newDraft(), tpl: ex.tpl, inputMode: 'text', raw: ex.text, myName: ex.myName });
    go('/new');
  };

  return (
    <>
      <h1>1분 체험</h1>
      <p className="muted">로그인 없이 키프가 어떻게 돌아가는지 봐요. 이 화면의 내용은 어디에도 저장되지 않아요.</p>
      <div className="seg" role="tablist" aria-label="체험 단계" style={{ margin: '10px 0 14px' }}>
        {STEP_NAMES.map((t, i) => <button key={t} role="tab" aria-selected={step === i} className={step === i ? 'on' : ''} onClick={() => setStep(i)}>{i + 1}. {t}</button>)}
      </div>

      {step === 0 && (
        <div className="card">
          <h2>어떤 약속을 해 봤나요?</h2>
          <div className="chips" style={{ marginBottom: 10 }}>{EXAMPLES.map((e) => <button key={e.key} className={'chip' + (e.key === key ? ' on' : '')} onClick={() => setKey(e.key)}>{e.label}</button>)}</div>
          <div className="quote" style={{ fontSize: 13.5 }}>{ex.text}</div>
          <p className="faint" style={{ marginTop: 8 }}>실제로는 이런 카톡 대화를 붙여넣거나 캡처를 올리면 돼요.</p>
          <button className="btn seal block" style={{ marginTop: 10 }} onClick={() => setStep(1)}>이 대화로 증서 만들기</button>
        </div>
      )}

      {step === 1 && (
        <>
          <div className="card flat"><p className="muted" style={{ margin: 0 }}>대화에서 <b>{doc.bName}</b>님, <b>{subj}</b>, <b>{korDate(deadline)}</b>을 찾아 {T.name}를 채웠어요. 로그인하면 AI가 더 꼼꼼히 정리하고, 빠진 곳은 질문으로 알려 줘요.</p></div>
          <Certificate doc={doc} flag="체험용 예시 · 저장되지 않음" />
          <div className="card flat"><p className="muted" style={{ margin: 0 }}>내가 서명하면 짧은 링크와 QR이 생겨요. 카톡으로 보내면 상대가 내용을 보고 서명해요. 서명이 끝나면 확인코드(SHA-256)로 위변조를 확인할 수 있어요.</p></div>
          <button className="btn seal block" onClick={() => setStep(2)}>상대가 받으면 어떻게 보이나요?</button>
        </>
      )}

      {step === 2 && (
        <>
          <div className="card seal">
            <div className="faint" style={{ marginBottom: 6 }}>{doc.bName}님이 카톡에서 링크를 열면</div>
            <h2>{doc.aName}님이 약속증서 확인을 요청했어요</h2>
            <p className="muted">앱을 설치하지 않아도 카톡 안에서 바로 내용을 보고, 이메일 인증 코드로 로그인해 서명해요. 내용이 다르면 수정 요청이나 거절도 할 수 있어요.</p>
            <button className="btn seal block" disabled>동의하고 인증 코드 받기</button>
            <p className="faint" style={{ marginTop: 6 }}>체험에서는 누를 수 없어요.</p>
          </div>
          <button className="btn seal block" onClick={() => setStep(3)}>기한이 지나면?</button>
        </>
      )}

      {step === 3 && (
        <>
          <div className="card">
            <h2>재촉은 키프가 단계적으로</h2>
            <p className="muted">기한 전에는 키프가 상대에게 직접 알려 주고, 기한이 지나면 내가 문구를 고르기만 하면 돼요. 밤 9시~아침 9시에는 보내지 않아요.</p>
            <ol className="try-timeline">
              {timeline.map((t) => (
                <li key={t.s.n}>
                  <div className="row between"><b>{t.s.label} · {t.s.name}</b><span className="faint" style={{ fontSize: 12 }}>{t.who}</span></div>
                  <div className="quote" style={{ marginTop: 4, fontSize: 13 }}>{t.text}</div>
                </li>
              ))}
            </ol>
            <p className="faint">상대가 갚으면 송금 캡처와 함께 ‘보냈어요’를 누르고, 내가 확인하면 완료 확인서가 만들어져요.</p>
          </div>
          <div className="card seal">
            <h2>내 약속으로 해 볼까요?</h2>
            <button className="btn seal block" onClick={start}>이 대화로 내 약속 만들기</button>
            <button className="btn block" style={{ marginTop: 8 }} onClick={() => go('/new')}>내 대화로 처음부터</button>
          </div>
        </>
      )}
    </>
  );
}

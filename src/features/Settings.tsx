import { useEffect, useState } from 'react';
import { accountCall, action, adminCall, ApiError, deleteAccount } from '../lib/api';
import { useAuth } from '../lib/auth';
import { supabase } from '../lib/supabase';
import { useToast } from '../lib/toast';
import { go } from '../lib/router';
import { saveFile } from '../lib/share';
import { LoginSheet } from '../components/LoginSheet';
import { currentSubscription, disablePush, enablePush, pushSupport } from '../lib/push';
import { PushGuide } from '../components/PushGuide';
import { setDemoMode, useDemoMode } from '../lib/demo';
import { getTheme, setTheme, type ThemePref } from '../lib/theme';
import { cleanKakaoUrl, cleanTossId } from '@domain/pay.ts';

const LEGACY_KEY = 'keep.web.v1';
export function hasLegacyLocal(): boolean {
  try { const a = JSON.parse(localStorage.getItem(LEGACY_KEY) || '[]'); return Array.isArray(a) && a.length > 0; } catch { return false; }
}

export function Settings() {
  const auth = useAuth();
  const toast = useToast();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [login, setLogin] = useState(false);
  const [importLog, setImportLog] = useState<string[]>([]);
  const [confirm, setConfirm] = useState('');

  const [emailOn, setEmailOn] = useState(true);
  const [changing, setChanging] = useState(false);
  const [codeSent, setCodeSent] = useState(false);
  const [code, setCode] = useState('');
  const [ipInfo, setIpInfo] = useState('');
  const [isAdmin, setIsAdmin] = useState(false);
  useEffect(() => { if (auth.userId) adminCall<{ admin: boolean }>({ action: 'me' }).then((r) => setIsAdmin(r.admin)).catch(() => {}); }, [auth.userId]);
  const [aiUse, setAiUse] = useState<{ used: number; limit: number; globalFull: boolean } | null>(null);
  useEffect(() => { if (auth.userId) accountCall<{ used: number; limit: number; globalFull: boolean }>({ action: 'ai_usage' }).then(setAiUse).catch(() => {}); }, [auth.userId]);
  const [pushOn, setPushOn] = useState(false);
  const [toss, setToss] = useState('');
  const [kakao, setKakao] = useState('');
  const [payLoaded, setPayLoaded] = useState(false);
  const [hour, setHour] = useState(9);
  const [theme, setThemeState] = useState<ThemePref>(() => getTheme());
  const [exporting, setExporting] = useState('');
  const saveHour = async (h: number) => {
    const prev = hour;
    setHour(h);
    const { error } = await supabase.from('profiles').update({ notify_hour: h }).eq('id', auth.userId!);
    if (error) { setHour(prev); toast('저장하지 못했어요.'); } else toast(`날짜 알림을 ${h < 12 ? '오전' : '오후'} ${h > 12 ? h - 12 : h}시에 보내요.`);
  };
  useEffect(() => {
    if (!auth.userId) return;
    supabase.from('profiles').select('pay_toss_id, pay_kakao_url, notify_hour').eq('id', auth.userId).maybeSingle().then(({ data }) => {
      const d = data as { pay_toss_id: string | null; pay_kakao_url: string | null; notify_hour: number | null } | null;
      setToss(d?.pay_toss_id || ''); setKakao(d?.pay_kakao_url || ''); setHour(d?.notify_hour ?? 9); setPayLoaded(true);
    });
  }, [auth.userId]);
  const savePay = async () => {
    const t = cleanTossId(toss), k = cleanKakaoUrl(kakao);
    if (t === null) return toast('토스 아이디는 영문·숫자·_.- 2~30자예요. 예: toss.me/keep_jh → keep_jh');
    if (k === null) return toast('카카오페이 송금 링크는 qr.kakaopay.com/… 형태예요.');
    const { error } = await supabase.from('profiles').update({ pay_toss_id: t || null, pay_kakao_url: k || null }).eq('id', auth.userId!);
    if (error) return toast('저장하지 못했어요.');
    setToss(t); setKakao(k); toast('송금 링크를 저장했어요. 내가 받을 돈 약속의 상대 화면에 버튼이 생겨요.');
  };
  // 프로필을 처음 받았을 때만 입력칸을 채운다(새로고침마다 쓰던 값을 덮지 않게)
  const [filled, setFilled] = useState(false);
  useEffect(() => {
    if (!auth.profile || filled) return;
    setName(auth.profile.display_name || ''); setEmailOn(auth.profile.notify_email_on ?? true); setFilled(true);
  }, [auth.profile, filled]);
  useEffect(() => { currentSubscription().then((s) => setPushOn(!!s)).catch(() => {}); }, []);
  const support = pushSupport();
  const demo = useDemoMode();

  if (!auth.ready) return null;
  if (!auth.userId) {
    return (<>
      <h1>설정</h1>
      <div className="card"><p className="muted">로그인하면 알림 받을 이메일을 정하고, 이전 버전 약속을 가져올 수 있어요.</p><button className="btn block" onClick={() => setLogin(true)}>로그인</button></div>
      {login && <LoginSheet reason="이메일로 받은 인증 코드로 로그인해 주세요." onClose={() => setLogin(false)} />}
    </>);
  }

  const saveProfile = async () => {
    if (!filled) return toast('내 정보를 아직 불러오는 중이에요. 잠시 후 다시 눌러 주세요.');
    setBusy(true);
    const { error } = await supabase.from('profiles').update({ display_name: name.trim() || null, notify_email_on: emailOn }).eq('id', auth.userId!);
    setBusy(false);
    if (error) return toast('저장하지 못했어요.');
    await auth.reloadProfile();
    toast('저장했어요.');
  };

  const importList = async (list: unknown[]) => {
    const log: string[] = [];
    for (const p of list) {
      const t = (p as { title?: string }).title || '약속';
      try {
        const r = await action<{ verified: boolean }>({ action: 'import', legacy: p });
        log.push(`✓ ${t}${r.verified ? ' (확인코드 일치)' : ''}`);
      } catch (e) {
        log.push(`✕ ${t}: ${e instanceof ApiError ? e.message : '가져오지 못함'}`);
      }
    }
    setImportLog(log);
  };

  return (
    <>
      <h1>설정</h1>
      <div className="card">
        <h2>내 정보</h2>
        <label className="f">이름 (증서 작성 시 기본값)</label>
        <input aria-label="이름 (증서 작성 시 기본값)" className="i" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
        <label className="check"><input type="checkbox" checked={emailOn} onChange={(e) => setEmailOn(e.target.checked)} /> 이메일로 알림 받기 (기한 알림·재촉·상대의 서명·요청)</label>
        <label className="f">알림 받는 이메일</label>
        <div className="linkrow"><span className="grow">{auth.profile?.notify_email || '로그인 이메일'}</span>{auth.profile?.notify_email && <span className="pill ok">확인됨</span>}</div>
        {!changing ? (
          <button className="btn small" style={{ marginTop: 6 }} onClick={() => { setChanging(true); setEmail(''); setCode(''); setCodeSent(false); }}>다른 주소로 바꾸기</button>
        ) : (
          <div style={{ marginTop: 6 }}>
            <input aria-label="새 알림 이메일" className="i" type="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="새 알림 이메일" disabled={codeSent} />
            {codeSent && <input aria-label="인증 코드" className="i otp" style={{ marginTop: 6 }} inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} placeholder="000000" />}
            <div className="row" style={{ marginTop: 6 }}>
              <button className="btn small" onClick={() => setChanging(false)}>취소</button>
              {!codeSent
                ? <button className="btn small primary grow" disabled={busy || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())} onClick={async () => {
                    setBusy(true);
                    try {
                      const r = await accountCall<{ verified?: boolean; sent?: boolean }>({ action: 'email_request', email: email.trim() });
                      if (r.verified) { toast('로그인 이메일로 되돌렸어요.'); setChanging(false); await auth.reloadProfile(); }
                      else { setCodeSent(true); toast('새 주소로 6자리 코드를 보냈어요. 10분 안에 입력해 주세요.'); }
                    } catch (e) { toast(e instanceof ApiError ? e.message : '코드를 보내지 못했어요.'); } finally { setBusy(false); }
                  }}>인증 코드 받기</button>
                : <button className="btn small primary grow" disabled={busy || code.length !== 6} onClick={async () => {
                    setBusy(true);
                    try { await accountCall({ action: 'email_verify', code }); toast('알림 이메일을 바꿨어요.'); setChanging(false); await auth.reloadProfile(); }
                    catch (e) { toast(e instanceof ApiError ? e.message : '확인하지 못했어요.'); } finally { setBusy(false); }
                  }}>확인</button>}
            </div>
          </div>
        )}
        <p className="faint" style={{ marginTop: 4 }}>다른 주소는 그 주소로 받은 코드를 입력해야 바뀌어요(다른 사람 주소로 알림이 가지 않게). iPhone은 홈 화면에 설치해야 푸시가 와서 이메일을 함께 보내요.</p>
        {auth.profileError && <div className="err">내 정보를 불러오지 못했어요. 새로고침해 주세요.</div>}
        <button className="btn primary block" style={{ marginTop: 10 }} disabled={busy || !filled} onClick={saveProfile}>{filled ? '저장' : '불러오는 중…'}</button>
      </div>

      <div className="card">
        <h2>알림</h2>
        <label className="f" htmlFor="notify-hour">날짜 알림 받을 시각</label>
        <select id="notify-hour" className="i" value={hour} disabled={!payLoaded} onChange={(e) => void saveHour(Number(e.target.value))}>
          {Array.from({ length: 12 }, (_, i) => i + 9).map((h) => <option key={h} value={h}>{h < 12 ? '오전' : '오후'} {h > 12 ? h - 12 : h}시{h === 9 ? ' (기본)' : ''}</option>)}
        </select>
        <p className="muted" style={{ marginTop: 6 }}>기한 3일 전·당일 알림, ‘재촉할 때예요’, 분할 회차 알림을 이 시각에 보내요. 서명·요청처럼 상대가 방금 한 일은 바로 알려 드리고, 밤 9시~아침 9시에는 보내지 않아요. 약속별로 끄려면 약속 화면의 ‘이 약속 알림 끄기’를 누르세요.</p>
        <h3 style={{ marginTop: 14 }}>이 기기 앱 알림</h3>
        {support === 'ok' ? (
          pushOn
            ? <button className="btn block" onClick={async () => { await disablePush(); setPushOn(false); toast('이 기기 앱 알림을 껐어요.'); }}>이 기기 알림 끄기</button>
            : <button className="btn primary block" onClick={async () => { try { await enablePush(auth.userId!); setPushOn(true); toast('이 기기에서 앱 알림을 받아요.'); } catch (e) { toast((e as Error).message); } }}>이 기기 알림 켜기</button>
        ) : (
          <PushGuide support={support} />
        )}
      </div>

      <div className="card">
        <h2>이전 버전 약속 가져오기</h2>
        <p className="muted">예전 키프(이 기기에만 저장되던 버전)에서 '백업 저장'으로 받은 파일을 올려 주세요. 주소가 바뀌어서 예전 브라우저 저장소는 자동으로 옮겨지지 않아요.</p>
        <label className="btn block">백업 파일 선택<input type="file" accept=".json,application/json" hidden onChange={async (e) => {
          const f = e.target.files?.[0]; e.target.value = '';
          if (!f) return;
          try {
            const data = JSON.parse(await f.text());
            if (data.app !== 'keep' || !Array.isArray(data.promises)) throw new Error();
            await importList(data.promises);
          } catch { toast('키프 백업 파일이 아니에요.'); }
        }} /></label>
        {hasLegacyLocal() && <button className="btn block" style={{ marginTop: 8 }} onClick={() => { try { void importList(JSON.parse(localStorage.getItem(LEGACY_KEY) || '[]')); } catch { toast('불러오지 못했어요.'); } }}>이 브라우저에 남은 약속 가져오기</button>}
        {importLog.length > 0 && <div className="quote" style={{ marginTop: 10 }}>{importLog.join('\n')}</div>}
      </div>

      {isAdmin && <button className="btn block" style={{ marginBottom: 12 }} onClick={() => go('/admin')}>운영자 · 신고 처리</button>}

      {aiUse && <div className="card flat">
        <div className="row between"><span className="muted">오늘 AI 사용</span><b>{aiUse.used}/{aiUse.limit}회</b></div>
        <p className="muted" style={{ marginTop: 6, fontSize: 13 }}>{aiUse.globalFull ? '오늘은 키프 전체 AI 사용량이 다 찼어요. 기본 방식(규칙·템플릿)으로 채워지고, 내일 0시(한국 시간)에 다시 쓸 수 있어요.' : '한도를 넘으면 AI 대신 기본 방식(규칙·템플릿)으로 채워져요. 매일 0시(한국 시간)에 초기화돼요.'}</p>
      </div>}

      <div className="card">
        <h2>내 기록 내보내기</h2>
        <p className="muted">내 약속 전부를 ZIP 하나로 받아요. 엑셀로 여는 약속 목록(CSV), 양쪽이 서명한 증서 파일(위변조 확인 가능), 증거 기록까지 들어 있는 원본 데이터(JSON)예요. 탈퇴하기 전 보관용으로도 쓰세요.</p>
        <button className="btn block" disabled={exporting !== ''} onClick={async () => {
          setExporting('준비하는 중…');
          try {
            const { exportAllRecords } = await import('../lib/exportAll');
            const r = await exportAllRecords(auth.userId!, setExporting);
            if (saveFile(r.name, r.blob, 'application/zip')) toast(`약속 ${r.count}건을 내보냈어요. 다운로드 폴더를 확인하세요.`, 5000);
          } catch (e) { toast((e as Error).message || '내보내지 못했어요.'); }
          finally { setExporting(''); }
        }}>{exporting ? <><span className="spin" /> {exporting}</> : '내 기록 전부 내려받기 (ZIP)'}</button>
        <p className="faint" style={{ marginTop: 6 }}>이름·계좌 같은 개인정보가 들어 있으니 안전한 곳에 보관하세요.</p>
      </div>

      <div className="card">
        <h2>화면 테마</h2>
        <div className="seg" role="radiogroup" aria-label="화면 테마">
          {([['system', '기기 설정'], ['light', '밝게'], ['dark', '어둡게']] as const).map(([k, t]) => (
            <button key={k} role="radio" aria-checked={theme === k} className={theme === k ? 'on' : ''} onClick={() => { setTheme(k); setThemeState(k); }}>{t}</button>
          ))}
        </div>
        <p className="faint" style={{ marginTop: 6 }}>약속증서는 종이 문서처럼 보이도록 어두운 테마에서도 밝게 보여요.</p>
      </div>

      <div className="card">
        <h2>송금 받을 링크 (선택)</h2>
        <p className="muted">적어 두면 내가 받을 돈 약속에서 상대 화면에 '토스'·'카카오페이' 송금 버튼이 생겨요. 증서에 적은 계좌는 따로 '계좌 복사' 버튼으로 보여요.</p>
        <label className="f" htmlFor="pay-toss">토스 아이디</label>
        <input id="pay-toss" className="i" placeholder="예: keep_jh (toss.me/ 뒤 부분)" value={toss} disabled={!payLoaded} onChange={(e) => setToss(e.target.value)} autoCapitalize="off" autoCorrect="off" />
        <p className="faint" style={{ fontSize: 12 }}>토스 앱 → 전체 → 토스 아이디에서 만들 수 있어요. 금액은 자동으로 채워져요.</p>
        <label className="f" htmlFor="pay-kakao">카카오페이 송금 링크</label>
        <input id="pay-kakao" className="i" placeholder="https://qr.kakaopay.com/…" value={kakao} disabled={!payLoaded} onChange={(e) => setKakao(e.target.value)} autoCapitalize="off" autoCorrect="off" />
        <p className="faint" style={{ fontSize: 12 }}>카카오페이 → 송금 → 송금코드에서 링크를 복사해 붙여넣으세요. 금액은 보내는 사람이 입력해요.</p>
        <button className="btn block" style={{ marginTop: 8 }} disabled={!payLoaded} onClick={savePay}>송금 링크 저장</button>
      </div>

      <div className="card">
        <div className="row between"><h2 style={{ margin: 0 }}>시연 모드</h2>
          <button className={'btn small ' + (demo ? 'primary' : '')} onClick={() => { setDemoMode(!demo); toast(demo ? '시연 모드를 껐어요.' : '시연 모드를 켰어요. 홈에서 시연 약속을 만들어 보세요.'); }}>{demo ? '켜짐 · 끄기' : '켜기'}</button></div>
        <p className="muted" style={{ marginTop: 8 }}>발표·시연용이에요. 켜면 홈에 '시연 약속' 칸이 생기고, 시연 약속 화면에서 시간 되감기(실제/D-3/D-day/D+3/D+7/D+14), A/B 화면 전환, 오전 9시 점검 즉시 실행을 쓸 수 있어요. 시연 데이터에는 '시연' 표시가 붙고 일반 목록에는 나오지 않아요.</p>
      </div>

      <div className="card flat">
        <div className="row between" style={{ marginBottom: 8 }}><span className="muted">서버가 보는 내 접속 IP</span><button className="btn small" onClick={async () => {
          try { const r = await accountCall<{ ip: string; source: string; headers: Record<string, string | null> }>({ action: 'ip_check' }); setIpInfo(`${r.ip || '알 수 없음'} (${r.source})\n${Object.entries(r.headers).map(([k, v]) => `${k}: ${v ?? '-'}`).join('\n')}`); }
          catch (e) { toast(e instanceof ApiError ? e.message : '확인하지 못했어요.'); }
        }}>확인</button></div>
        {ipInfo && <div className="quote" style={{ marginBottom: 8, fontSize: 12 }}>{ipInfo}</div>}
        <div className="row between" style={{ marginBottom: 8 }}><span className="muted">이용약관</span><button className="btn small" onClick={() => go('/terms')}>보기</button></div>
        <div className="row between" style={{ marginBottom: 8 }}><span className="muted">개인정보 처리 안내</span><button className="btn small" onClick={() => go('/privacy')}>보기</button></div>
        <div className="row between"><span className="muted">로그아웃</span><button className="btn small" onClick={async () => { await auth.signOut(); go('/'); }}>로그아웃</button></div>
      </div>
      <p className="faint" style={{ textAlign: 'center', fontSize: 12 }}>
        앱 버전 {(import.meta.env.VITE_BUILD_SHA || 'dev').slice(0, 7)} ·{' '}
        <button className="linklike" onClick={async () => {
          const reg = await navigator.serviceWorker?.getRegistration();
          await reg?.update().catch(() => {});
          location.reload();
        }}>새 버전 확인</button>
      </p>

      <details className="card flat">
        <summary style={{ cursor: 'pointer', fontWeight: 700 }}>탈퇴</summary>
        <div className="consent" style={{ marginTop: 10 }}>
          <p style={{ margin: 0 }}>· 상대 서명이 끝나지 않은 약속(작성 중·서명 대기·취소·거절)은 바로 지워져요.<br />
            · 양쪽이 서명한 증서는 <b>상대방의 증거로 남아요</b>. 대신 내 계정 연결·알림 이메일·푸시 구독을 지우고, 접속 IP와 기기 정보를 줄여서 보관해요(이름·서명·서명 시각·확인코드는 증서에 남아요).<br />
            · 남은 증서는 완료 후 1년, 미완료면 기한 후 10년이 지나면 파기해요.</p>
        </div>
        <label className="f">확인을 위해 '탈퇴'라고 입력해 주세요</label>
        <input aria-label="확인을 위해 '탈퇴'라고 입력해 주세요" className="i" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        <button className="btn seal block" style={{ marginTop: 8 }} disabled={confirm !== '탈퇴' || busy} onClick={async () => {
          setBusy(true);
          try { await deleteAccount(); await auth.signOut(); toast('탈퇴했어요. 그동안 고마웠어요.'); go('/'); }
          catch (e) { toast(e instanceof ApiError ? e.message : '탈퇴하지 못했어요.'); }
          finally { setBusy(false); }
        }}>탈퇴하기</button>
      </details>
    </>
  );
}

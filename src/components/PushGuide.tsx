import { useEffect, useState } from 'react';
import { currentSubscription, enablePush, pushSupport, type PushSupport } from '../lib/push';
import { detectInApp, externalOpenUrl } from '../lib/inapp';
import { useToast } from '../lib/toast';

const ShareIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true" style={{ verticalAlign: '-3px' }}>
    <path d="M12 3v12" /><path d="M8 7l4-4 4 4" /><path d="M5 11v9h14v-9" />
  </svg>
);
const PlusIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true" style={{ verticalAlign: '-3px' }}>
    <rect x="4" y="4" width="16" height="16" rx="4" /><path d="M12 8v8M8 12h8" />
  </svg>
);

/** 아이폰 홈 화면 설치 단계(그림 + 번호) */
export function IosInstallSteps() {
  return (
    <ol className="steps-guide">
      <li><b>사파리</b>로 이 화면을 열어요(카톡·인스타 안이라면 먼저 사파리로 열기).</li>
      <li>아래쪽(아이패드는 위쪽) <b>공유 버튼 <ShareIcon /></b>을 눌러요.</li>
      <li>목록을 올려 <b>홈 화면에 추가 <PlusIcon /></b>를 누르고 ‘추가’를 눌러요.</li>
      <li>홈 화면에 생긴 <b>키프 아이콘</b>으로 열어 로그인하고, 설정에서 <b>이 기기 알림 켜기</b>를 눌러요.</li>
    </ol>
  );
}

/** 지원 상태별 안내. 설정 화면과 홈 카드가 같이 쓴다 */
export function PushGuide({ support }: { support: PushSupport }) {
  const kind = detectInApp(navigator.userAgent);
  const ext = kind ? externalOpenUrl(kind, location.href) : null;
  if (support === 'ios-install') return <div className="notice"><b>아이폰은 홈 화면에 추가해야 앱 알림이 와요.</b><IosInstallSteps />그 전까지는 이메일로 알려 드려요.</div>;
  if (support === 'ios-old') return <div className="notice">iOS 16.4 이상에서만 웹 앱 알림을 받을 수 있어요. <b>설정 → 일반 → 소프트웨어 업데이트</b>로 업데이트하면 받을 수 있어요. 그 전까지는 이메일로 알려 드려요.</div>;
  if (support === 'kakao' || support === 'inapp') {
    return (
      <div className="notice">
        <b>{support === 'kakao' ? '카카오톡' : '이 앱'} 안에서는 앱 알림을 받을 수 없어요.</b> 크롬이나 사파리로 연 뒤 홈 화면에 추가해 주세요. 그 전까지는 이메일로 알려 드려요.
        {ext ? <a className="btn small block" style={{ marginTop: 8 }} href={ext}>외부 브라우저에서 열기</a> : <div style={{ marginTop: 6 }}>오른쪽 위(또는 아래) 메뉴에서 ‘다른 브라우저로 열기’를 눌러요.</div>}
      </div>
    );
  }
  if (support === 'denied') return <div className="notice">이 브라우저에서 알림이 차단돼 있어요. 브라우저 설정 → 사이트 설정 → 알림에서 키프를 허용해 주세요. 아이폰 홈 화면 앱은 아이폰 <b>설정 → 알림 → 키프</b>에서 켜요.</div>;
  if (support === 'unsupported') return <div className="notice">이 브라우저는 앱 알림을 지원하지 않아요. 이메일로 알려 드려요.</div>;
  if (support === 'no-key') return <div className="notice">앱 알림 설정이 아직 준비되지 않았어요. 이메일로 알려 드려요.</div>;
  return null;
}

const DISMISS_KEY = 'keep.pushNudge.until';

/** 홈 위쪽: 이 기기 알림을 아직 못 받는 경우에만 한 번 알려 주는 카드(닫으면 14일 동안 숨김) */
export function PushNudgeCard({ userId }: { userId: string }) {
  const toast = useToast();
  const [support] = useState<PushSupport>(() => pushSupport());
  const [subscribed, setSubscribed] = useState<boolean | null>(null);
  const [hidden, setHidden] = useState(() => { try { return Number(localStorage.getItem(DISMISS_KEY) || 0) > Date.now(); } catch { return false; } });
  useEffect(() => { currentSubscription().then((s) => setSubscribed(!!s)).catch(() => setSubscribed(false)); }, []);
  const show = !hidden && (support === 'ios-install' || support === 'ios-old' || support === 'kakao' || support === 'inapp' || (support === 'ok' && subscribed === false));
  if (!show) return null;
  const dismiss = () => { try { localStorage.setItem(DISMISS_KEY, String(Date.now() + 14 * 864e5)); } catch { /* 무시 */ } setHidden(true); };
  return (
    <div className="card flat push-nudge">
      <div className="row between"><b>기한 알림을 휴대폰으로 받아 보세요</b><button className="btn small ghost" onClick={dismiss} aria-label="알림 안내 닫기">닫기</button></div>
      {support === 'ok'
        ? <>
          <p className="muted" style={{ margin: '6px 0 8px' }}>약속 3일 전·당일, 상대의 서명과 요청을 바로 알려 드려요. 밤 9시~아침 9시에는 보내지 않아요.</p>
          <button className="btn primary block" onClick={async () => { try { await enablePush(userId); setSubscribed(true); toast('이 기기에서 앱 알림을 받아요.'); } catch (e) { toast((e as Error).message); } }}>이 기기 알림 켜기</button>
        </>
        : <div style={{ marginTop: 6 }}><PushGuide support={support} /></div>}
    </div>
  );
}

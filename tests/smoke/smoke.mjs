// 배포 후 실제 서버 점검: 점검 전용 계정 두 개로 '작성 → 미리보기 → 연결 → 서명 → 확정'을 한 바퀴 돌린다.
//  · 점검 약속은 시연(is_demo) 약속으로 만들어 목록·통계·자동 알림에서 빠진다.
//  · 점검 계정은 이메일 알림을 꺼서 메일이 나가지 않는다(주소도 .invalid).
//  · 결과를 job_runs('smoke')에 남겨 운영자 '서비스 상태'에서 보인다. 실패하면 종료 코드 1.
// 필요한 환경 변수: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY(마스킹됨), SITE_URL
import { createClient } from '@supabase/supabase-js';

const URL_ = process.env.SUPABASE_URL;
const PUB = process.env.SUPABASE_PUBLISHABLE_KEY;
const SECRET = process.env.SUPABASE_SECRET_KEY;
const SITE = process.env.SITE_URL;
if (!URL_ || !PUB || !SECRET || !SITE) { console.error('환경 변수가 없어요: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY, SITE_URL'); process.exit(2); }

const admin = createClient(URL_, SECRET, { auth: { persistSession: false, autoRefreshToken: false } });
const steps = [];
const step = async (name, fn) => {
  const t = Date.now();
  try { const r = await fn(); steps.push(`✓ ${name} (${Date.now() - t}ms)`); console.log(`✓ ${name}`); return r; }
  catch (e) { steps.push(`✕ ${name}: ${e.message}`); throw new Error(`${name}: ${e.message}`); }
};
const expect = (cond, msg) => { if (!cond) throw new Error(msg); };

async function fn(name, body, token) {
  const res = await fetch(`${URL_}/functions/v1/${name}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: PUB, Authorization: `Bearer ${token || PUB}` },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json };
}

/** 점검 계정 세션: 없으면 만들고, 메일 없이 매직링크 토큰으로 로그인 */
async function sessionFor(email) {
  const created = await admin.auth.admin.createUser({ email, email_confirm: true });
  if (created.error && !/already|registered|exists/i.test(created.error.message)) throw new Error(created.error.message);
  const link = await admin.auth.admin.generateLink({ type: 'magiclink', email });
  if (link.error) throw new Error(link.error.message);
  const client = createClient(URL_, PUB, { auth: { persistSession: false, autoRefreshToken: false } });
  const v = await client.auth.verifyOtp({ type: 'magiclink', token_hash: link.data.properties.hashed_token });
  if (v.error || !v.data.session) throw new Error(v.error?.message || '세션 없음');
  // 프로필을 만들고 이메일 알림을 꺼서 점검 중 메일이 나가지 않게
  await client.rpc('keep_profile_ensure');
  const up = await client.from('profiles').update({ notify_email_on: false }).eq('id', v.data.user.id);
  if (up.error) throw new Error('알림 끄기 실패: ' + up.error.message);
  return { client, token: v.data.session.access_token, userId: v.data.user.id };
}

const SIG = [[10, 30, 40, 10, 70, 40, 100, 12, 130, 38]];
const kstPlus = (d) => new Date(Date.now() + 9 * 3600e3 + d * 864e5).toISOString().slice(0, 10);

let ok = false;
try {
  await step('웹앱 열림·새 버전 반영', async () => {
    // Pages 반영이 조금 늦을 수 있어 새 버전(커밋)이 보일 때까지 최대 2분 기다린다
    const want = process.env.EXPECT_VERSION || '';
    for (let i = 0; ; i++) {
      const r = await fetch(SITE + '?v=' + Date.now(), { redirect: 'follow', headers: { 'cache-control': 'no-cache' } });
      const html = await r.text();
      expect(r.ok, `HTTP ${r.status}`);
      expect(html.includes('키프'), '페이지에 키프가 없어요');
      const ver = html.match(/name="keep-version" content="([^"]*)"/)?.[1] || '';
      if (!want || ver === want) return;
      if (i >= 6) throw new Error(`배포된 버전(${ver.slice(0, 7) || '없음'})이 이번 커밋(${want.slice(0, 7)})과 달라요`);
      await new Promise((res) => setTimeout(res, 20000));
    }
  });
  await step('서버 함수 응답(잘못된 코드는 400)', async () => {
    const r = await fn('promise-public', { code: '!!' });
    expect(r.status === 400 && r.json.error === 'CODE', `예상과 다름: ${r.status} ${JSON.stringify(r.json)}`);
  });
  const A = await step('점검 계정 A 로그인', () => sessionFor('smoke-a@keep.invalid'));
  const B = await step('점검 계정 B 로그인', () => sessionFor('smoke-b@keep.invalid'));
  const made = await step('A: 증서 작성·서명', async () => {
    const r = await fn('promise-action', {
      action: 'create', tpl: 'loan', isDemo: true, agree: true, signature: SIG,
      fields: { title: '[자동 점검] 배포 확인', aName: '점검A', bName: '점검B', amount: '1000', deadline: kstPlus(7), method: '계좌이체' },
    }, A.token);
    expect(r.status === 200 && r.json.code, `작성 실패: ${r.status} ${JSON.stringify(r.json)}`);
    return r.json;
  });
  await step('로그인 전 미리보기', async () => {
    const r = await fn('promise-public', { code: made.code });
    expect(r.status === 200 && r.json.status === 'pending_b' && r.json.signedA, `미리보기 이상: ${r.status} ${JSON.stringify(r.json).slice(0, 200)}`);
  });
  await step('B: 연결(동의)', async () => {
    const r = await fn('promise-action', { action: 'claim', code: made.code, consent: true }, B.token);
    expect(r.status === 200, `연결 실패: ${r.status} ${JSON.stringify(r.json)}`);
  });
  await step('B: 서명 → 확정', async () => {
    const row = await B.client.from('promises').select('version').eq('id', made.id).single();
    expect(!row.error, '약속을 읽지 못함(RLS): ' + row.error?.message);
    const r = await fn('promise-action', { action: 'sign', id: made.id, version: row.data.version, signature: SIG, agree: true }, B.token);
    expect(r.status === 200, `서명 실패: ${r.status} ${JSON.stringify(r.json)}`);
  });
  await step('A: 확정 상태·확인코드·증거 기록 사슬', async () => {
    const p = await A.client.from('promises').select('status, current_hash').eq('id', made.id).single();
    expect(p.data?.status === 'active' && /^[0-9a-f]{64}$/.test(p.data.current_hash || ''), `상태 이상: ${JSON.stringify(p.data)}`);
    const ev = await A.client.from('events').select('type, hash, prev_hash').eq('promise_id', made.id).order('id');
    const list = ev.data || [];
    expect(list.length >= 3, `기록 ${list.length}건`);
    list.forEach((e, i) => expect(i === 0 ? e.prev_hash === null : e.prev_hash === list[i - 1].hash, `${i + 1}번째 기록의 사슬이 끊김`));
  });
  await step('제삼자(미로그인)는 약속을 못 읽음', async () => {
    const anon = createClient(URL_, PUB, { auth: { persistSession: false } });
    const r = await anon.from('promises').select('id').eq('id', made.id);
    expect(!r.data || r.data.length === 0, 'RLS가 막지 않음');
  });
  ok = true;
} catch (e) {
  console.error('✕ 점검 실패:', e.message);
}

const detail = steps.join('\n');
try { await admin.rpc('keep_job_mark', { p_name: 'smoke', p_ok: ok, p_detail: detail }); } catch (e) { console.error('결과 기록 실패', e.message); }
if (!ok) { try { await admin.rpc('keep_error_log', { p_fn: 'smoke', p_msg: detail.slice(-900) }); } catch { /* 무시 */ } }
console.log(ok ? '배포 점검 통과' : '배포 점검 실패');
process.exit(ok ? 0 : 1);

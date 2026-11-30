// 375px · 카카오톡 인앱 UA로 주요 화면을 캡처한다. Supabase 응답은 page.route로 흉내 낸다.
// 사용: npm run build && npx vite preview --port 4173 & node tests/e2e/screens.mjs <출력폴더>
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PW_PATH || 'playwright');
const OUT = process.argv[2] || 'screens';
const BASE = 'http://localhost:4173/keep/';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 KAKAOTALK 10.8.0';
const A = '11111111-1111-4111-8111-111111111111', B = '22222222-2222-4222-8222-222222222222';
const now = new Date().toISOString();
const ymd = (d) => new Date(Date.now() + 9 * 3600e3 + d * 864e5).toISOString().slice(0, 10);

const promise = (over) => ({
  id: 'aaaaaaaa-0000-4000-8000-000000000001', share_code: 'K7MX2QPA', template: 'loan', title: '민수 월세 30만원', amount: 300000,
  interest_rate: null, late_interest_rate: null, repay_account: '국민 123-456-789012', item: null, task: null, deadline: ymd(-4), method: '계좌이체',
  penalty: '늦으면 밥 한 번 사기', memo: null, installments: [], amendments: [], status: 'active', revise_note: null, current_hash: 'a3f19c0e5b7d2e8841c6f0aa9d3e2b17c55e0f9a8b7c6d5e4f3a2b1c0d9e8f7a',
  canonical_version: 3, legacy_doc: null, deadline_version: 1, version: 3, is_demo: false, created_by: A, created_at: now, updated_at: now,
  parties: [
    { promise_id: 'x', role: 'A', user_id: A, display_name: '박제훈', signature_sha256: 'ab12cd34ef', signed_at: now, consent_at: now },
    { promise_id: 'x', role: 'B', user_id: B, display_name: '김민수', signature_sha256: 'cd34ef56ab', signed_at: now, consent_at: now },
  ], ...over,
});
const SIG = { v: 1, w: 200, h: 60, strokes: [[20, 40, 40, 15, 60, 45, 80, 18, 100, 42, 130, 20, 160, 35]] };

async function shot(page, name) {
  await page.waitForTimeout(400);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  if (overflow) console.warn('가로 넘침:', name);
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });
  console.log('📸', name);
}

async function ctxFor(browser, user, rows, ua = UA) {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 760 }, userAgent: ua, deviceScaleFactor: 1, locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
  if (user) {
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const tok = 'h.' + Buffer.from(JSON.stringify({ sub: user, exp, role: 'authenticated' })).toString('base64url') + '.s';
    await ctx.addInitScript(([u, t, e]) => localStorage.setItem('keep.auth', JSON.stringify({ access_token: t, refresh_token: 'r', expires_at: e, expires_in: 3600, token_type: 'bearer', user: { id: u, aud: 'authenticated', email: 'x@example.com', app_metadata: {}, user_metadata: {}, created_at: '' } })), [user, tok, exp]);
  }
  await ctx.route('**/rest/v1/**', (route) => {
    const u = route.request().url();
    const one = route.request().headers()['accept']?.includes('vnd.pgrst.object');
    let body = [];
    if (u.includes('/profiles')) body = [{ id: user, display_name: '박제훈', notify_email: null, notify_push: true }];
    else if (u.includes('/promises')) body = rows;
    else if (u.includes('/events')) body = rows[0]?._events || [];
    else if (u.includes('/nudges')) body = rows[0]?._nudges || [];
    else if (u.includes('/payments')) body = rows[0]?._payments || [];
    else body = [];
    route.fulfill({ json: one ? body[0] ?? null : body });
  });
  await ctx.route('**/functions/v1/promise-action', (route) => route.fulfill({ json: { A: SIG, B: SIG } }));
  await ctx.route('**/functions/v1/promise-public', (route) => route.fulfill({ json: {
    code: 'K7MX2QPA', tpl: 'loan', title: '민수 월세 30만원', status: 'pending_b', aName: '박*훈', bName: '김*수', amount: 300000, interestRate: null, lateInterestRate: null,
    item: '', task: '', deadline: ymd(25), method: '계좌이체', penalty: '늦으면 밥 한 번 사기', hasAccount: true, hasMemo: false, signedA: true, signedB: false, bLinked: false, createdAt: now, bEmailHint: 'm*******@gmail.com' } }));
  await ctx.route('https://fonts.googleapis.com/**', (r) => r.continue());
  return ctx;
}

const browser = await chromium.launch();
{ // 로그인 전
  const ctx = await ctxFor(browser, null, []);
  const p = await ctx.newPage();
  await p.goto(BASE); await shot(p, '01-홈-로그인전');
  await p.goto(BASE + '#/new'); await p.getByText('돈 빌려주기').click(); await p.getByText('증서 초안 만들기').click(); await shot(p, '02-새약속-2단계');
  await p.getByText('반복해서 갚기').click(); await p.getByPlaceholder('50000').fill('50000'); await p.getByText('회당 금액').scrollIntoViewIfNeeded(); await p.screenshot({ path: `${OUT}/02b-반복약속.png`, fullPage: true }); console.log('📸', '02b-반복약속');
  await p.getByText('반복해서 갚기').click();
  await p.getByText('서명하러 가기').click(); await shot(p, '03-새약속-3단계');
  await p.getByText('이름 입력으로 서명').click(); await p.locator('#typed-sig').fill('박제훈'); await shot(p, '03b-이름입력서명');
  await p.getByText('손글씨로 서명하기').click();
  await p.locator('canvas').scrollIntoViewIfNeeded(); const box = await p.locator('canvas').boundingBox();
  await p.mouse.move(box.x + 30, box.y + 60); await p.mouse.down(); await p.mouse.move(box.x + 120, box.y + 20, { steps: 5 }); await p.mouse.move(box.x + 220, box.y + 90, { steps: 5 }); await p.mouse.move(box.x + 280, box.y + 30, { steps: 5 }); await p.mouse.up();
  await p.getByText('본인이 직접 서명합니다').click();
  await p.getByText('로그인하고 서명하기').click(); await p.mouse.move(0, 0);
  await shot(p, '04-로그인시트');
  await p.goto(BASE + '#/p/K7MX2QPA'); await p.reload(); await shot(p, '05-B-첫진입-미리보기');
  await ctx.close();
}
{ // A: 서명 대기 (QR)
  const pending = promise({ status: 'pending_b', version: 1, current_hash: 'x', parties: [promise().parties[0], { ...promise().parties[1], user_id: null, signed_at: null, signature_sha256: null, consent_at: null }] });
  const ctx = await ctxFor(browser, A, [pending]);
  const p = await ctx.newPage();
  await p.goto(BASE + '#/p/K7MX2QPA'); await shot(p, '06-A-서명요청-QR');
  await ctx.close();
}
{ // B: 진행 중 (D+4)
  const ctx = await ctxFor(browser, B, [promise()]);
  await ctx.route('**/functions/v1/promise-action', (route) => {
    const body = JSON.parse(route.request().postData() || '{}');
    route.fulfill({ json: body.action === 'pay_info' ? { toss: 'keep_jh', kakao: 'https://qr.kakaopay.com/Ej7AbC123' } : { A: SIG, B: SIG } });
  });
  const p = await ctx.newPage();
  await p.goto(BASE + '#/p/K7MX2QPA'); await shot(p, '07-B-진행중');
  await p.goto(BASE + '#/'); await shot(p, '08-홈-B목록');
  await ctx.close();
}
{ // A: D+4 재촉 (1차)
  const ctx = await ctxFor(browser, A, [promise()]);
  const p = await ctx.newPage();
  await p.goto(BASE + '#/p/K7MX2QPA'); await p.waitForTimeout(500); await shot(p, '10-A-재촉-1차');
  await p.goto(BASE + '#/settings'); await shot(p, '11-설정-알림');
  await ctx.close();
}
{ // B: 받은 알림함 (자동 알림 + 재촉)
  const nudges = [
    { id: 'n1', stage: 1, status: 'auto_sent', message: null, tone: null, relation: null, deadline_version: 1, created_at: now, sent_at: now },
    { id: 'n2', stage: 2, status: 'auto_sent', message: null, tone: null, relation: null, deadline_version: 1, created_at: now, sent_at: now },
    { id: 'n3', stage: 3, status: 'sent', message: '민수야 30만원 약속 기억나? 이번 주 안에 어떻게 할지만 알려줘!', tone: 2, relation: '친구', deadline_version: 1, created_at: now, sent_at: now },
  ];
  const ctx = await ctxFor(browser, B, [promise({ _nudges: nudges })]);
  const p = await ctx.newPage();
  await p.goto(BASE + '#/p/K7MX2QPA'); await p.waitForTimeout(500); await shot(p, '12-B-받은알림');
  await ctx.close();
}
{ // 시연: 혼자 A·B, D+3으로 되감음
  const demoP = promise({ is_demo: true, demo_offset_days: 3, title: '[시연] 민수 30만원', parties: [promise().parties[0], { ...promise().parties[1], user_id: A }] });
  const ctx = await ctxFor(browser, A, [demoP]);
  await ctx.addInitScript(() => localStorage.setItem('keep.demo', '1'));
  const p = await ctx.newPage();
  await p.goto(BASE + '#/p/K7MX2QPA'); await p.waitForTimeout(500); await shot(p, '13-시연-A화면');
  await p.getByText(/^B 상대방/).click(); await p.waitForTimeout(300); await shot(p, '14-시연-B화면');
  await p.goto(BASE + '#/'); await p.waitForTimeout(500); await shot(p, '15-시연-홈');
  await ctx.close();
}
{ // 상환 장부(부분 상환) + 여러 명 정산 작성
  const pays = [
    { id: 'p1', promise_id: 'x', amount: 100000, paid_on: ymd(-6), installment_no: null, note: '토스로 보냄', ai_reading: null, confirmed_by_a: true, created_at: now, answered_at: now },
    { id: 'p2', promise_id: 'x', amount: 50000, paid_on: ymd(-2), installment_no: null, note: '현금으로 받음', ai_reading: null, confirmed_by_a: true, created_at: now, answered_at: now },
  ];
  const ctx = await ctxFor(browser, A, [promise({ _payments: pays })]);
  const p = await ctx.newPage();
  await p.goto(BASE + '#/p/K7MX2QPA'); await p.waitForTimeout(600); await shot(p, '16-상환장부');
  await p.goto(BASE + '#/new'); await p.waitForTimeout(300);
  await p.getByText('경비 정산 확인서').click(); await p.getByText('직접 입력').click(); await p.getByText('다음', { exact: true }).click();
  await p.getByText('여러 명에게 한 번에').click();
  await p.locator('input[inputmode=numeric]').first().fill('120000');
  await p.locator('textarea').first().fill('오태양, 김하늘, 최수빈');
  await shot(p, '17-여러명정산');
  await ctx.close();
}
{ // A: 완료
  const done = promise({ status: 'done', _events: [{ id: 1, promise_id: 'x', actor_role: 'A', type: 'done', payload: { early_days: 0 }, canon: '{"early_days":0}', created_at: now, sim_at: null, prev_hash: null, hash: 'h' }] });
  const ctx = await ctxFor(browser, A, [done]);
  const p = await ctx.newPage();
  await p.goto(BASE + '#/p/K7MX2QPA'); await p.waitForTimeout(800); await shot(p, '09-A-완료');
  await p.locator('summary', { hasText: '약속증서' }).click(); await p.getByText('증서 파일 저장').click(); await p.waitForTimeout(600); await p.screenshot({ path: `${OUT}/20-인앱저장안내.png` }); console.log('📸', '20-인앱저장안내');
  await ctx.close();
}
{ // 받을 돈·갚을 돈
  const id = (n) => 'aaaaaaaa-0000-4000-8000-00000000000' + n;
  const rows = [
    promise({ id: id(1), share_code: 'K7MX2QPA', title: '민수 월세 30만원', deadline: ymd(-4) }),
    promise({ id: id(2), share_code: 'K7MX2QPB', title: '지은 콘서트 티켓', amount: 120000, deadline: ymd(6), parties: [{ promise_id: 'x', role: 'A', user_id: A, display_name: '박제훈' }, { promise_id: 'x', role: 'B', user_id: B, display_name: '이지은' }] }),
    promise({ id: id(3), share_code: 'K7MX2QPC', title: '여행 숙소비 정산', template: 'split', amount: 80000, deadline: ymd(2), parties: [{ promise_id: 'x', role: 'A', user_id: B, display_name: '김민수' }, { promise_id: 'x', role: 'B', user_id: A, display_name: '박제훈' }] }),
  ];
  const ctx = await ctxFor(browser, A, rows);
  await ctx.route('**/rest/v1/payments**', (route) => route.fulfill({ json: [{ promise_id: id(1), amount: 100000, confirmed_by_a: true }, { promise_id: id(2), amount: 20000, confirmed_by_a: null }] }));
  const p = await ctx.newPage();
  await p.goto(BASE + '#/'); await p.waitForTimeout(500); await shot(p, '18-홈-돈현황');
  await p.goto(BASE + '#/money'); await p.waitForTimeout(500); await shot(p, '19-받을돈갚을돈');
  await ctx.close();
}
{ // 아이폰 사파리(홈 화면 앱 아님): 홈 위쪽 알림 안내
  const SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
  const ctx = await ctxFor(browser, A, [promise()], SAFARI);
  const p = await ctx.newPage();
  await p.goto(BASE + '#/'); await p.waitForTimeout(500); await p.screenshot({ path: `${OUT}/21-아이폰알림안내.png` }); console.log('📸', '21-아이폰알림안내');
  await ctx.close();
}
{ // 로그인 없이 체험
  const ctx = await ctxFor(browser, null, []);
  const p = await ctx.newPage();
  await p.goto(BASE + '#/try'); await p.waitForTimeout(300); await p.getByText('이 대화로 증서 만들기').click(); await shot(p, '22-체험-증서');
  await p.getByText('상대가 받으면 어떻게').click(); await p.getByText('기한이 지나면?').click(); await shot(p, '23-체험-재촉');
  await ctx.close();
}
{ // 다크 모드
  const ctx = await ctxFor(browser, B, [promise()]);
  await ctx.route('**/functions/v1/promise-action', (route) => {
    const body = JSON.parse(route.request().postData() || '{}');
    route.fulfill({ json: body.action === 'pay_info' ? { toss: 'keep_jh', kakao: null } : { A: SIG, B: SIG } });
  });
  const p = await ctx.newPage();
  await p.emulateMedia({ colorScheme: 'dark' });
  await p.goto(BASE + '#/'); await p.waitForTimeout(500); await shot(p, '24-다크-홈');
  await p.goto(BASE + '#/p/K7MX2QPA'); await p.waitForTimeout(600); await shot(p, '25-다크-진행중');
  await p.goto(BASE + '#/settings'); await p.waitForTimeout(500); await shot(p, '26-다크-설정');
  await p.goto(BASE + '#/new'); await p.waitForTimeout(300); await shot(p, '27-다크-새약속');
  await ctx.close();
}
await browser.close();

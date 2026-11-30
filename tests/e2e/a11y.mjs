// 접근성 자동 검사(axe-core, WCAG 2.1 A·AA): 주요 화면을 밝은·어두운 테마로 열어 위반을 모은다.
// 사용: npm run build && npx vite preview --port 4173 & node tests/e2e/a11y.mjs
// 위반이 있으면 목록을 보여 주고 종료 코드 1.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { A, B, BASE, SIG, ctxFor, promise } from './mock.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW_PATH || 'playwright');
const AXE = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');

const SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const pages = [
  { name: '홈(로그인 전)', user: null, rows: [], path: '#/' },
  { name: '1분 체험', user: null, rows: [], path: '#/try' },
  { name: '새 약속', user: A, rows: [], path: '#/new' },
  { name: '상대방 첫 화면', user: null, rows: [], path: '#/p/K7MX2QPA' },
  { name: '홈(로그인)', user: A, rows: [promise()], path: '#/' },
  { name: '진행 중(작성자)', user: A, rows: [promise()], path: '#/p/K7MX2QPA' },
  { name: '진행 중(상대방)', user: B, rows: [promise()], path: '#/p/K7MX2QPA' },
  { name: '받을 돈·갚을 돈', user: A, rows: [promise()], path: '#/money' },
  { name: '위변조 확인', user: A, rows: [], path: '#/verify' },
  { name: '설정', user: A, rows: [], path: '#/settings' },
  { name: '먼저 요청하기', user: A, rows: [], path: '#/ask' },
  { name: '먼저 요청하기(로그인 전)', user: null, rows: [], path: '#/ask' },
  { name: '이용약관', user: null, rows: [], path: '#/terms' },
  { name: '개인정보 처리 안내', user: null, rows: [], path: '#/privacy' },
];

const browser = await chromium.launch();
const found = new Map();
for (const scheme of ['light', 'dark']) {
  for (const pg of pages) {
    const ctx = await ctxFor(browser, pg.user, pg.rows, SAFARI);
    await ctx.route('**/functions/v1/promise-action', (route) => route.fulfill({ json: { A: SIG, B: SIG, toss: null, kakao: null } }));
    const p = await ctx.newPage();
    await p.emulateMedia({ colorScheme: scheme });
    await p.goto(BASE + pg.path);
    await p.waitForTimeout(700);
    await p.addScriptTag({ content: AXE });
    const res = await p.evaluate(async () => {
      const r = await axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] }, resultTypes: ['violations'] });
      return r.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.slice(0, 4).map((n) => ({ target: n.target.join(' '), summary: n.failureSummary?.split('\n').slice(0, 3).join(' / ') })) }));
    });
    for (const v of res) {
      const k = v.id;
      const cur = found.get(k) || { ...v, where: [] };
      cur.where.push(`${pg.name}(${scheme === 'dark' ? '어둡게' : '밝게'})`);
      for (const n of v.nodes) if (cur.nodes.length < 8 && !cur.nodes.some((x) => x.target === n.target)) cur.nodes.push(n);
      found.set(k, cur);
    }
    await ctx.close();
  }
}
await browser.close();
if (!found.size) { console.log(`접근성 위반 없음 (${pages.length}개 화면 × 밝게·어둡게)`); process.exit(0); }
for (const v of found.values()) {
  console.log(`\n✕ [${v.impact}] ${v.id}: ${v.help}\n  화면: ${v.where.join(', ')}`);
  for (const n of v.nodes) console.log(`  - ${n.target}\n    ${n.summary}`);
}
process.exit(1);

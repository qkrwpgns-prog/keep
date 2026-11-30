// 먼저 요청하기 확인: 받은 요청 화면 → 수락하면 증서 쓰기 2단계가 요청 내용으로 채워지는지(가짜 서버)
import { createRequire } from 'node:module';
import { A, BASE, ctxFor, ymd, now } from './mock.mjs';
const { chromium } = createRequire(import.meta.url)(process.env.PW_PATH || 'playwright');
const OUT = process.argv[2] || '.';
const browser = await chromium.launch();
const ctx = await ctxFor(browser, A, []);
await ctx.route('**/functions/v1/promise-public', (route) => route.fulfill({ json: {
  code: 'R7MX2QPA', tpl: 'loan', status: 'open', note: '다음 달 알바비 들어오면 바로 갚을게', createdAt: now, mine: false, promiseCode: null,
  fields: { title: '월세 30만원', aName: '', bName: '김민수', amount: 300000, item: '', task: '', deadline: ymd(30), method: '계좌이체', penalty: '' } } }));
const p = await ctx.newPage();
await p.goto(BASE + '#/r/R7MX2QPA'); await p.waitForTimeout(600);
await p.screenshot({ path: `${OUT}/ask-view.png`, fullPage: true });
await p.getByText('수락하고 증서 쓰기').click(); await p.waitForTimeout(600);
const bName = await p.getByLabel('빌린 사람 (상대)').inputValue();
const amount = await p.getByLabel('빌린 금액 (원)').inputValue();
const notice = await p.getByText('요청으로 쓰는 증서예요').count();
const emailBox = await p.getByLabel('상대 이메일 (선택)').count();
await p.screenshot({ path: `${OUT}/ask-accept.png` });
console.log({ bName, amount, notice, emailBox });
await p.goto(BASE + '#/ask'); await p.waitForTimeout(500);
await p.screenshot({ path: `${OUT}/ask-new.png`, fullPage: true });
await browser.close();
if (bName !== '김민수' || amount !== '300000' || notice !== 1 || emailBox !== 0) process.exit(1);

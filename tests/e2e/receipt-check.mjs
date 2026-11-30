// 영수증 정산 확인: 가짜 AI 응답으로 '영수증 사진으로 채우기' → 총액·제목이 채워지는지
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { A, BASE, ctxFor } from './mock.mjs';
const { chromium } = createRequire(import.meta.url)(process.env.PW_PATH || 'playwright');
const OUT = process.argv[2] || '.';
// 1×1 PNG
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
writeFileSync(`${OUT}/r.png`, PNG);
const browser = await chromium.launch();
const ctx = await ctxFor(browser, A, []);
let sent = null;
await ctx.route('**/functions/v1/ai', (route) => {
  sent = JSON.parse(route.request().postData() || '{}');
  route.fulfill({ json: { ai: true, data: { readable: true, total: 128000, store: '바다횟집', date: '2026-11-28', items: [{ name: '모둠회', amount: 98000 }, { name: '매운탕', amount: 30000 }] } } });
});
const p = await ctx.newPage();
await p.goto(BASE + '#/new');
await p.getByText('경비 정산 확인서').click(); await p.getByText('직접 입력').click(); await p.getByText('다음', { exact: true }).click();
await p.getByText('여러 명에게 한 번에').click();
await p.locator('input[type=file][capture]').setInputFiles(`${OUT}/r.png`);
await p.waitForTimeout(1500);
const total = await p.getByLabel('총액 (원)').inputValue();
const title = await p.getByLabel('제목').inputValue();
await p.getByLabel('정산할 사람 (쉼표나 줄바꿈으로 구분, 최대 20명)').fill('오태양, 김하늘, 최수빈');
await p.waitForTimeout(300);
await p.screenshot({ path: `${OUT}/receipt.png`, fullPage: true });
console.log('보낸 요청:', sent?.action, '총액:', total, '제목:', title);
await browser.close();
if (sent?.action !== 'receipt' || total !== '128000' || title !== '바다횟집 정산') process.exit(1);

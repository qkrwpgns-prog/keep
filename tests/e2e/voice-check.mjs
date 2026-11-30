// 음성 입력 확인: 가짜 음성 인식기로 '말로 입력' → 대화 칸에 붙는지, 규칙 추출로 증서가 채워지는지
import { createRequire } from 'node:module';
import { BASE, ctxFor } from './mock.mjs';
const { chromium } = createRequire(import.meta.url)(process.env.PW_PATH || 'playwright');
const OUT = process.argv[2] || '.';
const browser = await chromium.launch();
const ctx = await ctxFor(browser, null, [], 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36');
await ctx.addInitScript(() => {
  class FakeRec {
    start() {
      setTimeout(() => this.onresult?.({ resultIndex: 0, results: [{ isFinal: false, 0: { transcript: '민수한테 30만원' } }] }), 100);
      setTimeout(() => this.onresult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: '민수한테 30만원 빌려줬고 12월 15일까지 계좌로 갚기로 했어' } }] }), 600);
    }
    stop() { this.onend?.(); } abort() { this.onend?.(); }
  }
  for (const k of ['SpeechRecognition', 'webkitSpeechRecognition']) Object.defineProperty(window, k, { value: FakeRec, configurable: true, writable: true });
});
const p = await ctx.newPage();
await p.goto(BASE + '#/new');
await p.getByLabel('내 이름 (작성자)').fill('박제훈');
await p.getByText('🎤 말로 입력').click();
await p.waitForTimeout(300);
await p.screenshot({ path: `${OUT}/voice-1.png` });
await p.waitForTimeout(600);
await p.getByText('듣는 중 · 멈추기').click();
const raw = await p.getByLabel('약속이 담긴 대화나 메모').inputValue();
console.log('대화 칸:', JSON.stringify(raw));
await p.getByText('증서 초안 만들기').click();
await p.waitForTimeout(500);
const amount = await p.getByLabel('빌린 금액 (원)').inputValue().catch(() => '?');
const due = await p.locator('input[type=date]').first().inputValue().catch(() => '?');
console.log('금액:', amount, '기한:', due);
await p.screenshot({ path: `${OUT}/voice-2.png`, fullPage: true });
await browser.close();
if (!raw.includes('박제훈: 민수한테 30만원') || amount !== '300000' || !due.endsWith('-12-15')) process.exit(1);

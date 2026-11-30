// 상대방이 먼저 요청하기: 요청 → 수락(작성자 서명) → 요청자만 서명, 거절·취소, 권한
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { askPreview, handleAction, ActionError } from '../../supabase/functions/_shared/actions.ts';
import { addDays, kstToday } from '../../supabase/functions/_shared/domain/dates.ts';
import { asUser, ctxFor, fakeSenders, newUser, pool, SIG, testDb } from './harness.ts';

const now = new Date();
const fake = fakeSenders();
let REQ: string, LEND: string, OTHER: string;
const email = async (u: string) => (await pool.query('select email from auth.users where id = $1', [u])).rows[0].email as string;
const ctx = async (u: string | null) => ({ ...ctxFor(u, now), userEmail: u ? await email(u) : null, senders: fake.senders, appUrl: 'https://example.test/keep/' });
const act = async (u: string, body: Record<string, unknown>) => handleAction(testDb, await ctx(u), body);
const version = async (id: string) => (await pool.query('select version from promises where id = $1', [id])).rows[0].version as number;
const expectErr = async (p: Promise<unknown>, code: string) =>
  expect(p).rejects.toSatisfy((e: unknown) => e instanceof ActionError && e.code === code);
const askFields = { title: '월세 빌려줘', aName: '박제훈', bName: '김민수', amount: '300000', deadline: addDays(kstToday(now), 20), method: '계좌이체' };

beforeAll(async () => {
  REQ = await newUser('요청자'); LEND = await newUser('빌려줄사람'); OTHER = await newUser('제삼자');
  await pool.query(`update profiles set notify_email = $2 where id = $1`, [REQ, 'req@mail.test']);
});
afterAll(async () => { await pool.end(); });

describe('먼저 요청하기', () => {
  it('요청 → 미리보기(로그인 전 이름 가림) → 수락하면 요청자 이메일로만 서명 가능, 요청자에게 알림', async () => {
    const a = await act(REQ, { action: 'ask_create', tpl: 'loan', fields: askFields, note: '다음 달에 꼭 갚을게' }) as { code: string };
    const anon = await askPreview(testDb, await ctx(null), a.code);
    expect(anon).toMatchObject({ status: 'open', tpl: 'loan', note: '다음 달에 꼭 갚을게', mine: false });
    expect(anon.fields.bName).not.toBe('김민수');
    expect((await askPreview(testDb, await ctx(LEND), a.code)).fields.bName).toBe('김민수');
    expect(JSON.stringify(anon)).not.toContain('@');

    await expectErr(act(REQ, { action: 'create', askCode: a.code, tpl: 'loan', fields: askFields, signature: SIG, agree: true }), 'ASK_SELF');
    fake.sent.length = 0;
    const p = await act(LEND, { action: 'create', askCode: a.code, tpl: 'loan', fields: askFields, bEmail: 'hacker@evil.test', signature: SIG, agree: true }) as { id: string; code: string };
    const [b] = (await pool.query(`select expected_email from parties where promise_id = $1 and role = 'B'`, [p.id])).rows;
    expect(b.expected_email).toBe(await email(REQ));
    expect(fake.sent.some((x) => x.to === 'req@mail.test' && /요청을 받아 증서를 만들었어요/.test(x.title))).toBe(true);
    const mine = await askPreview(testDb, await ctx(REQ), a.code);
    expect(mine).toMatchObject({ status: 'used', mine: true, promiseCode: p.code });

    await expectErr(act(OTHER, { action: 'claim', code: p.code, consent: true }), 'EMAIL_MISMATCH');
    await act(REQ, { action: 'claim', code: p.code, consent: true });
    await act(REQ, { action: 'sign', id: p.id, version: await version(p.id), signature: SIG, agree: true });
    expect((await pool.query('select status from promises where id = $1', [p.id])).rows[0].status).toBe('active');
    await expectErr(act(OTHER, { action: 'create', askCode: a.code, tpl: 'loan', fields: askFields, signature: SIG, agree: true }), 'ASK_CLOSED');
  });

  it('받은 쪽은 거절(요청자에게 알림), 보낸 쪽만 취소, 처리한 요청은 다시 못 바꿈', async () => {
    const a = await act(REQ, { action: 'ask_create', tpl: 'lend', fields: { bName: '김민수', item: '닌텐도 스위치', deadline: addDays(kstToday(now), 7) } }) as { code: string };
    await expectErr(act(LEND, { action: 'ask_cancel', code: a.code }), 'NOT_MINE');
    fake.sent.length = 0;
    await act(LEND, { action: 'ask_decline', code: a.code, reason: '이번엔 어려워' });
    expect(fake.sent.some((x) => x.to === 'req@mail.test' && x.body.includes('이번엔 어려워'))).toBe(true);
    await expectErr(act(REQ, { action: 'ask_cancel', code: a.code }), 'ASK_CLOSED');
    const c = await act(REQ, { action: 'ask_create', tpl: 'team', fields: { bName: '김민수', task: 'PPT 5장' } }) as { code: string };
    await act(REQ, { action: 'ask_cancel', code: c.code });
    expect((await askPreview(testDb, await ctx(REQ), c.code)).status).toBe('cancelled');
  });

  it('빈칸 검사, 로그인 필요', async () => {
    await expectErr(act(REQ, { action: 'ask_create', tpl: 'loan', fields: { bName: '김민수' } }), 'MISSING');
    await expect(handleAction(testDb, ctxFor(null, now), { action: 'ask_create', tpl: 'loan', fields: askFields })).rejects.toSatisfy((e: unknown) => e instanceof ActionError && e.code === 'LOGIN');
  });

  it('요청자는 자기 요청만 보이고 이메일 열은 못 읽는다', async () => {
    expect((await asUser<{ code: string }>(REQ, 'select code from asks')).length).toBeGreaterThan(0);
    expect(await asUser(OTHER, 'select code from asks')).toEqual([]);
    await expect(asUser(REQ, 'select requester_email from asks')).rejects.toThrow(/permission denied/);
  });
});

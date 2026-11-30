// 알림 받을 시각: 날짜 알림만 고른 시각으로, 즉시 알림·시연은 그대로
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { handleAction } from '../../supabase/functions/_shared/actions.ts';
import { enqueue, runDaily } from '../../supabase/functions/_shared/notify.ts';
import { addDays, kstYmd } from '../../supabase/functions/_shared/domain/dates.ts';
import { asUser, ctxFor, newUser, pool, SIG, testDb } from './harness.ts';

const kst10 = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 1));
const BASE = kst10(new Date(Date.now() - 864e5 + 9 * 3600e3)); // 어제 10:00 KST
const today = kstYmd(BASE);
const atKst = (h: number) => new Date(Date.parse(today + 'T00:00:00+09:00') + h * 3600e3).toISOString();
let A: string, B: string;
const act = (u: string, body: Record<string, unknown>) => handleAction(testDb, ctxFor(u, BASE), body);
const version = async (id: string) => (await pool.query('select version from promises where id = $1', [id])).rows[0].version as number;
const after = async (pid: string, kind: string) => (await pool.query('select send_after from notifications where promise_id = $1 and kind = $2', [pid, kind])).rows.map((r) => new Date(r.send_after).toISOString());

beforeAll(async () => {
  A = await newUser('작성자'); B = await newUser('상대방');
  await pool.query(`update profiles set notify_email = 'b@mail.test' where id = $1`, [B]);
  await pool.query(`update profiles set notify_email = 'a@mail.test' where id = $1`, [A]);
});
afterAll(async () => { await pool.end(); });

async function activePromise(offset: number) {
  const r = await act(A, { action: 'create', tpl: 'loan', fields: { title: '시각 약속', aName: '박제훈', bName: '김민수', amount: '10000', deadline: addDays(today, offset), method: '계좌이체' }, signature: SIG, agree: true }) as { id: string; code: string };
  await act(B, { action: 'claim', code: r.code, consent: true });
  await act(B, { action: 'sign', id: r.id, version: await version(r.id), signature: SIG, agree: true });
  return r;
}

describe('알림 받을 시각', () => {
  it('본인만 9~20시로 바꿀 수 있다', async () => {
    await asUser(B, 'update profiles set notify_hour = 18 where id = $1', [B]);
    await expect(asUser(B, 'update profiles set notify_hour = 22 where id = $1', [B])).rejects.toThrow(/check constraint/);
    expect((await pool.query('select notify_hour from profiles where id = $1', [B])).rows[0].notify_hour).toBe(18);
  });

  it('D-3 자동 알림은 고른 시각(18시), 기본 9시인 사람은 점검 시각 그대로', async () => {
    const p = await activePromise(3);
    await runDaily(testDb, BASE);
    expect(await after(p.id, 'auto_1')).toEqual([atKst(18)]);
    const q = await activePromise(-3); // A에게 '재촉할 때예요'(A는 기본 9시)
    await runDaily(testDb, BASE);
    expect(await after(q.id, 'prompt_3')).toEqual([BASE.toISOString()]);
  });

  it('즉시 알림(서명 등)과 시연은 미루지 않는다', async () => {
    const ids = await enqueue(testDb, BASE, { userId: B, promiseId: null, kind: 'signed', title: 't', body: 'b', url: null });
    const r = await pool.query('select send_after from notifications where id = any($1)', [ids]);
    expect(new Date(r.rows[0].send_after).toISOString()).toBe(BASE.toISOString());
    const ids2 = await enqueue(testDb, BASE, { userId: B, promiseId: null, kind: 'auto_1', title: 't', body: 'b', url: null, immediate: true });
    const r2 = await pool.query('select send_after from notifications where id = any($1)', [ids2]);
    expect(new Date(r2.rows[0].send_after).toISOString()).toBe(BASE.toISOString());
  });
});

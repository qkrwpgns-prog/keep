// 오류 감시: 기록·메일 빈도 제한, 정기 작업 상태, 감시(watchdog), 민감정보 가림
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { markJob, reportError, scrub, watchdog, type MonitorDb } from '../../supabase/functions/_shared/monitor.ts';
import { asService, fakeSenders, pool } from './harness.ts';

const mon: MonitorDb = {
  logError: (fn, msg, u) => asService('select public.keep_error_log($1, $2, $3) as v', [fn, msg, u ?? null]),
  jobMark: async (n, ok, d) => { await asService('select public.keep_job_mark($1, $2, $3) as v', [n, ok, d]); },
  jobs: async () => (await pool.query('select name, last_ok, last_error, last_detail from job_runs')).rows,
};
const ADMINS = ['ops@keep.test'];
const fake = fakeSenders();

beforeEach(async () => { fake.sent.length = 0; await pool.query('delete from error_log'); await pool.query('delete from job_runs'); });
afterAll(async () => { await pool.end(); });

describe('오류 감시', () => {
  it('같은 함수 오류는 30분에 한 번만 메일, 기록은 모두 남는다', async () => {
    await reportError(mon, fake.senders, ADMINS, 'promise-action', new Error('boom 1'));
    await reportError(mon, fake.senders, ADMINS, 'promise-action', new Error('boom 2'));
    await reportError(mon, fake.senders, ADMINS, 'ai', new Error('other'));
    expect(fake.sent.map((x) => x.title)).toEqual(['[키프 오류] promise-action', '[키프 오류] ai']);
    expect((await pool.query('select count(*)::int as c from error_log')).rows[0].c).toBe(3);
    await pool.query(`update error_log set at = now() - interval '31 minutes'`);
    await reportError(mon, fake.senders, ADMINS, 'promise-action', new Error('boom 3'));
    expect(fake.sent).toHaveLength(3);
  });

  it('메일·기록에 이메일 주소·토큰·키를 남기지 않는다', async () => {
    expect(scrub('user a.b@c.com token eyJhbGciOi.eyJzdWIi.sig key sk_live_ABCDEFGHIJKL')).toBe('user (이메일) token (토큰) key (키)');
    await reportError(mon, fake.senders, ADMINS, 'account', new Error('no user x@y.com'));
    expect((await pool.query('select message from error_log')).rows[0].message).toBe('no user (이메일)');
  });

  it('매일 점검이 26시간 넘게 성공하지 않으면 감시가 알린다', async () => {
    await markJob(mon, 'daily', true, { checked: 3 });
    expect(await watchdog(mon, fake.senders, ADMINS, new Date())).toEqual([]);
    await pool.query(`update job_runs set last_ok = now() - interval '27 hours' where name = 'daily'`);
    const p = await watchdog(mon, fake.senders, ADMINS, new Date());
    expect(p[0]).toContain('27시간째');
    expect(fake.sent.some((x) => x.title === '[키프 오류] watchdog' && x.body.includes('27시간째'))).toBe(true);
  });

  it('발송이 한꺼번에 실패하면 알린다, 일부 성공이면 알리지 않는다', async () => {
    expect(await watchdog(mon, fake.senders, ADMINS, new Date(), { sent: 2, failed: 6 })).toEqual([]);
    expect((await watchdog(mon, fake.senders, ADMINS, new Date(), { sent: 0, failed: 6 }))[0]).toContain('SMTP');
  });

  it('작업 실패 기록과 운영자 상태 요약', async () => {
    await markJob(mon, 'daily', true, 'ok');
    await markJob(mon, 'daily', false, 'db down');
    const h = await asService<{ jobs: { name: string; last_ok: string | null; last_error: string | null; last_detail: string }[]; errors_24h: number }>('select public.keep_admin_health() as v', []);
    expect(h.jobs[0]).toMatchObject({ name: 'daily', last_detail: 'db down' });
    expect(h.jobs[0].last_ok && h.jobs[0].last_error).toBeTruthy();
    expect(h.errors_24h).toBe(0);
  });

  it('일반 사용자는 오류 기록을 볼 수 없다', async () => {
    const c = await pool.connect();
    try {
      await c.query('begin'); await c.query('set local role authenticated');
      await expect(c.query('select * from error_log')).rejects.toThrow(/permission denied/);
    } finally { await c.query('rollback').catch(() => {}); c.release(); }
  });
});

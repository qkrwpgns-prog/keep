// 매일 09:00 KST (pg_cron이 호출): 단계 점검 → 알림 큐 → 바로 발송, 보존 기한 지난 약속 파기
// 결과는 job_runs('daily')에 남기고, 실패하면 운영자에게 알린다(오류 감시).
import { flush, purge, runDaily } from '../_shared/notify.ts';
import { markJob, reportError } from '../_shared/monitor.ts';
import { adminList } from '../_shared/adminActions.ts';
import { adminClient, json, senders, supabaseDb, supabaseMonitor } from '../_shared/server.ts';

Deno.serve(async (req) => {
  const admin = adminClient();
  const { data: ok } = await admin.rpc('keep_check_cron_secret', { p_secret: req.headers.get('x-cron-secret') || '' });
  if (!ok) return json(req, { error: 'FORBIDDEN' }, 403);
  const db = supabaseDb(admin), mon = supabaseMonitor(admin), snd = senders();
  try {
    const now = new Date();
    const daily = await runDaily(db, now, { appUrl: Deno.env.get('APP_BASE_URL') || undefined });
    const sent = await flush(db, snd, { ids: daily.queued });
    const purged = await purge(db);
    const summary = { checked: daily.checked, queued: daily.queued.length, sent, purged };
    console.log(JSON.stringify({ daily: daily.log, sent, purged }));
    await markJob(mon, 'daily', true, summary);
    return json(req, summary);
  } catch (e) {
    await markJob(mon, 'daily', false, String((e as Error)?.message || e));
    await reportError(mon, snd, adminList(Deno.env.get('ADMIN_EMAILS')), 'cron-daily', e);
    return json(req, { error: 'SERVER' }, 500);
  }
});

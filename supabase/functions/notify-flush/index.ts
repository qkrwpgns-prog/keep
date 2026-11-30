// 15분마다 (pg_cron이 호출): 밤사이 미뤄 둔 알림 등 보낼 차례가 된 알림 발송
// 끝에 감시(watchdog): 매일 점검이 멈췄거나 발송이 한꺼번에 실패하면 운영자에게 알린다.
import { flush } from '../_shared/notify.ts';
import { markJob, reportError, watchdog } from '../_shared/monitor.ts';
import { adminList } from '../_shared/adminActions.ts';
import { adminClient, json, senders, supabaseDb, supabaseMonitor } from '../_shared/server.ts';

Deno.serve(async (req) => {
  const admin = adminClient();
  const { data: ok } = await admin.rpc('keep_check_cron_secret', { p_secret: req.headers.get('x-cron-secret') || '' });
  if (!ok) return json(req, { error: 'FORBIDDEN' }, 403);
  const mon = supabaseMonitor(admin), snd = senders(), admins = adminList(Deno.env.get('ADMIN_EMAILS'));
  try {
    const r = await flush(supabaseDb(admin), snd, { limit: 100 });
    await markJob(mon, 'flush', true, r);
    const problems = await watchdog(mon, snd, admins, new Date(), r);
    return json(req, { ...r, problems });
  } catch (e) {
    await markJob(mon, 'flush', false, String((e as Error)?.message || e));
    await reportError(mon, snd, admins, 'notify-flush', e);
    return json(req, { error: 'SERVER' }, 500);
  }
});

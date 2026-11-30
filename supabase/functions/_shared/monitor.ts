// 오류 감시(런타임 무관 → 로컬 테스트와 Edge Function이 같은 코드를 쓴다)
//  · 서버 함수의 예상치 못한 오류 → error_log + 운영자 메일(같은 종류는 30분에 한 번)
//  · 정기 작업 상태(job_runs): 매일 점검이 26시간 넘게 성공하지 않았거나, 발송이 한꺼번에 실패하면 알림
import type { Senders } from './notify.ts';
import { emailHtml } from './notify.ts';

export interface MonitorDb {
  logError(fn: string, message: string, userId?: string | null): Promise<boolean>;
  jobMark(name: string, ok: boolean, detail: string): Promise<void>;
  jobs(): Promise<{ name: string; last_ok: string | null; last_error: string | null; last_detail: string | null }[]>;
}

/** 메일에 넣기 전에 다듬기: 길이 제한, 이메일 주소·토큰처럼 보이는 값 가림 */
export const scrub = (s: string) => s
  .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, '(이메일)')
  .replace(/eyJ[\w-]+\.[\w-]+\.[\w-]+/g, '(토큰)')
  .replace(/\b(sk|sb)_[A-Za-z0-9_-]{10,}/g, '(키)')
  .slice(0, 800);

async function alertAdmins(senders: Senders | undefined, admins: string[], subject: string, body: string) {
  if (!senders || !admins.length) return;
  for (const to of admins) {
    try { await senders.email(to, subject, body, emailHtml(subject, body, null)); } catch (e) { console.error('alert mail', e); }
  }
}

/** 예상치 못한 오류 기록 + 필요하면 운영자 메일. 감시 자체가 실패해도 원래 응답을 막지 않는다 */
export async function reportError(db: MonitorDb, senders: Senders | undefined, admins: string[], fn: string, e: unknown, userId?: string | null) {
  const msg = scrub(String((e as { stack?: string; message?: string })?.message || e));
  try {
    if (await db.logError(fn, msg, userId ?? null)) {
      await alertAdmins(senders, admins, `[키프 오류] ${fn}`, `${fn} 함수에서 예상치 못한 오류가 났어요.\n\n${msg}\n\n같은 함수의 오류는 30분 동안 다시 메일로 보내지 않아요. 운영자 화면의 '서비스 상태'에서 최근 오류를 볼 수 있어요.`);
    }
  } catch (err) { console.error('monitor', err); }
}

/** 정기 작업 결과 기록 */
export async function markJob(db: MonitorDb, name: string, ok: boolean, detail: unknown) {
  try { await db.jobMark(name, ok, scrub(typeof detail === 'string' ? detail : JSON.stringify(detail))); } catch (e) { console.error('monitor', e); }
}

export const DAILY_STALE_HOURS = 26;

/**
 * 15분마다 발송 작업 끝에 실행: 매일 점검이 멈췄거나, 이번 발송이 모두 실패했으면 알림.
 * 돌려주는 값은 발견한 문제 목록(테스트용).
 */
export async function watchdog(db: MonitorDb, senders: Senders | undefined, admins: string[], now: Date, flushResult?: { sent: number; failed: number }): Promise<string[]> {
  const problems: string[] = [];
  try {
    const daily = (await db.jobs()).find((j) => j.name === 'daily');
    const last = daily?.last_ok ? Date.parse(daily.last_ok) : null;
    if (last !== null && now.getTime() - last > DAILY_STALE_HOURS * 3600e3) problems.push(`매일 점검이 ${Math.floor((now.getTime() - last) / 3600e3)}시간째 성공하지 않았어요(마지막 성공 ${daily!.last_ok}).`);
    if (flushResult && flushResult.failed >= 5 && flushResult.sent === 0) problems.push(`알림 ${flushResult.failed}건이 한꺼번에 발송에 실패했어요. 메일(SMTP) 비밀번호나 푸시 키를 확인해 주세요.`);
  } catch (e) { problems.push(`상태를 확인하지 못했어요: ${scrub(String((e as Error)?.message || e))}`); }
  for (const p of problems) await reportError(db, senders, admins, 'watchdog', p);
  return problems;
}

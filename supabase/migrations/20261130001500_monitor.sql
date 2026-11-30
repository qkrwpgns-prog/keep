-- 오류 감시: 서버 함수의 예상치 못한 오류와 정기 작업(매일 점검·발송) 상태를 남기고, 운영자에게 메일로 알린다.
--  같은 종류의 알림은 30분에 한 번만 보낸다(메일 폭주 방지). 개인정보는 사용자 id 외에 남기지 않는다.

create table public.error_log (
  id bigserial primary key,
  at timestamptz not null default now(),
  fn text not null check (char_length(fn) <= 40),
  message text not null check (char_length(message) <= 1000),
  user_id uuid,
  alerted boolean not null default false
);
create index error_log_fn_at on public.error_log (fn, at desc);

create table public.job_runs (
  name text primary key,
  last_ok timestamptz,
  last_error timestamptz,
  last_detail text check (last_detail is null or char_length(last_detail) <= 1000),
  updated_at timestamptz not null default now()
);

alter table public.error_log enable row level security;
alter table public.job_runs enable row level security;
revoke all on public.error_log, public.job_runs from anon, authenticated;
revoke all on sequence public.error_log_id_seq from anon, authenticated;
grant all on public.error_log, public.job_runs to service_role;
grant all on sequence public.error_log_id_seq to service_role;

-- 오류 기록. 같은 fn으로 30분 안에 알림을 보낸 적이 없으면 true(이번에 알림)
create function public.keep_error_log(p_fn text, p_msg text, p_user uuid default null) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_alert boolean;
begin
  v_alert := not exists (select 1 from public.error_log where fn = left(p_fn, 40) and alerted and at > now() - interval '30 minutes');
  insert into public.error_log (fn, message, user_id, alerted) values (left(p_fn, 40), left(coalesce(p_msg, ''), 1000), p_user, v_alert);
  delete from public.error_log where at < now() - interval '30 days';
  return v_alert;
end $$;

create function public.keep_job_mark(p_name text, p_ok boolean, p_detail text) returns void
language sql security definer set search_path = '' as $$
  insert into public.job_runs (name, last_ok, last_error, last_detail, updated_at)
  values (p_name, case when p_ok then now() end, case when p_ok then null else now() end, left(p_detail, 1000), now())
  on conflict (name) do update set
    last_ok = case when p_ok then now() else public.job_runs.last_ok end,
    last_error = case when p_ok then public.job_runs.last_error else now() end,
    last_detail = left(p_detail, 1000), updated_at = now();
$$;

-- 운영자 화면: 작업 상태, 최근 오류, 하루 발송 실패 수
create function public.keep_admin_health() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'jobs', coalesce((select jsonb_agg(to_jsonb(j) order by j.name) from public.job_runs j), '[]'::jsonb),
    'errors', coalesce((select jsonb_agg(jsonb_build_object('at', e.at, 'fn', e.fn, 'message', e.message, 'alerted', e.alerted) order by e.at desc)
                        from (select * from public.error_log order by at desc limit 30) e), '[]'::jsonb),
    'errors_24h', (select count(*) from public.error_log where at > now() - interval '24 hours'),
    'failed_notifications_24h', (select count(*) from public.notifications where status = 'failed' and created_at > now() - interval '24 hours'),
    'now', now()
  );
$$;

revoke all on function public.keep_error_log(text, text, uuid), public.keep_job_mark(text, boolean, text), public.keep_admin_health() from public, anon, authenticated;
grant execute on function public.keep_error_log(text, text, uuid), public.keep_job_mark(text, boolean, text), public.keep_admin_health() to service_role;

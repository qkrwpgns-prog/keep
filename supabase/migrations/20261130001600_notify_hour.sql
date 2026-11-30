-- 알림 받을 시각 고르기: 날짜에 맞춰 보내는 알림(3일 전·당일·재촉할 때예요·회차 알림)을 받는 사람이 고른 시각(9~20시 KST)에 보낸다.
-- 서명·요청 같은 즉시 알림은 그대로 바로(밤 21시~아침 9시는 기존처럼 9시로 미룸).
alter table public.profiles add column notify_hour smallint not null default 9 check (notify_hour between 9 and 20);
grant select (notify_hour), update (notify_hour) on public.profiles to authenticated;

create or replace function public.keep_enqueue(p jsonb) returns bigint[]
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (p ->> 'user_id')::uuid;
  v_promise uuid := (p ->> 'promise_id')::uuid;
  v_prof public.profiles;
  v_email text;
  v_ids bigint[] := '{}';
  v_id bigint;
  v_after timestamptz := coalesce((p ->> 'send_after')::timestamptz, now());
begin
  if v_user is null then return v_ids; end if;
  select * into v_prof from public.profiles where id = v_user and deleted_at is null;
  if not found then return v_ids; end if;
  if coalesce((p ->> 'respect_mute')::boolean, true) and v_promise is not null
     and exists (select 1 from public.notification_prefs where user_id = v_user and promise_id = v_promise and muted) then
    return v_ids;
  end if;
  -- 날짜에 맞춰 보내는 알림(scheduled)은 받는 사람이 고른 시각(KST) 이후로
  if coalesce((p ->> 'scheduled')::boolean, false) then
    v_after := greatest(v_after, ((date_trunc('day', v_after at time zone 'Asia/Seoul') + make_interval(hours => v_prof.notify_hour)) at time zone 'Asia/Seoul'));
  end if;
  if v_prof.notify_push and exists (select 1 from public.push_subscriptions where user_id = v_user) then
    insert into public.notifications (user_id, promise_id, channel, kind, title, body, url, send_after)
    values (v_user, v_promise, 'push', p ->> 'kind', p ->> 'title', p ->> 'body', p ->> 'url', v_after)
    returning id into v_id;
    v_ids := v_ids || v_id;
  end if;
  v_email := coalesce(v_prof.notify_email, (select u.email from auth.users u where u.id = v_user));
  if v_prof.notify_email_on and v_email is not null then
    insert into public.notifications (user_id, promise_id, channel, kind, title, body, url, send_after)
    values (v_user, v_promise, 'email', p ->> 'kind', p ->> 'title', coalesce(p ->> 'email_body', p ->> 'body'), p ->> 'url', v_after)
    returning id into v_id;
    v_ids := v_ids || v_id;
  end if;
  return v_ids;
end $$;

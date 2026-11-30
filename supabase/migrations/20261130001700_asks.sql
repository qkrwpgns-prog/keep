-- 상대방이 먼저 요청하기: 빌리는(약속하는) 쪽이 요청을 만들어 링크로 보내면,
-- 받는(빌려주는) 쪽이 수락해 기존 흐름(작성자 서명 → 요청자 서명)으로 증서를 만든다.
-- 요청자의 로그인 이메일을 서버에만 두고, 수락해서 만든 증서는 그 이메일로만 서명할 수 있게 한다.

create table public.asks (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8}$'),
  requester uuid references auth.users (id) on delete cascade,
  requester_email text not null check (char_length(requester_email) <= 200),
  template text not null check (template in ('loan', 'lend', 'pledge', 'team', 'split')),
  fields jsonb not null,
  note text check (note is null or char_length(note) <= 300),
  status text not null default 'open' check (status in ('open', 'used', 'declined', 'cancelled')),
  promise_id uuid references public.promises (id) on delete set null,
  created_at timestamptz not null default now(),
  answered_at timestamptz
);
create index asks_requester on public.asks (requester, created_at desc);

alter table public.asks enable row level security;
revoke all on public.asks from anon, authenticated;
grant all on public.asks to service_role;
-- 요청자는 자기 요청 목록을 볼 수 있다(이메일 열은 빼고)
grant select (id, code, requester, template, fields, note, status, promise_id, created_at, answered_at) on public.asks to authenticated;
create policy asks_self on public.asks for select to authenticated using (requester = auth.uid());

create function public.keep_ask_create(p jsonb) returns jsonb
language sql security definer set search_path = '' as $$
  insert into public.asks (code, requester, requester_email, template, fields, note)
  values (p ->> 'code', (p ->> 'requester')::uuid, lower(p ->> 'requester_email'), p ->> 'template', p -> 'fields', nullif(p ->> 'note', ''))
  returning jsonb_build_object('id', id, 'code', code);
$$;

create function public.keep_ask_get(p_code text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select to_jsonb(a) from public.asks a where a.code = p_code;
$$;

-- open일 때만 바꾼다(두 번 수락·거절 방지). 바꿨으면 요청 행, 아니면 null
create function public.keep_ask_answer(p_code text, p_status text, p_promise uuid default null) returns jsonb
language sql security definer set search_path = '' as $$
  update public.asks set status = p_status, promise_id = p_promise, answered_at = now()
  where code = p_code and status = 'open' and p_status in ('used', 'declined', 'cancelled')
  returning to_jsonb(asks.*);
$$;

revoke all on function public.keep_ask_create(jsonb), public.keep_ask_get(text), public.keep_ask_answer(text, text, uuid) from public, anon, authenticated;
grant execute on function public.keep_ask_create(jsonb), public.keep_ask_get(text), public.keep_ask_answer(text, text, uuid) to service_role;

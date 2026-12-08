-- Pagamentos MB WAY (ifthenpay). A chave de cada professor nunca é legível pela app:
-- só a função mbway (service role) a lê. A administração grava-a por RPC.
create table if not exists public.payment_gateway_keys (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  provider text not null default 'ifthenpay' check (provider in ('ifthenpay')),
  mbway_key text not null check (length(mbway_key) between 4 and 64),
  enabled boolean not null default true,
  updated_by uuid references public.profiles(id),
  updated_at timestamptz not null default now()
);
alter table public.payment_gateway_keys enable row level security;
revoke all on public.payment_gateway_keys from anon, authenticated;

create table if not exists public.mbway_requests (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references public.student_payments(id) on delete cascade,
  owner_id uuid not null references public.profiles(id),
  student_id uuid not null references public.student_profiles(id),
  order_id text not null,
  request_id text,
  phone text not null,
  amount_cents integer not null check (amount_cents > 0),
  status text not null default 'pending' check (status in ('pending','paid','rejected','expired','error')),
  message text,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists mbway_requests_payment on public.mbway_requests(payment_id, created_at desc);
alter table public.mbway_requests enable row level security;
revoke all on public.mbway_requests from anon, authenticated;

-- Só administração: gravar/remover a chave de um professor.
create or replace function public.set_mbway_key(p_profile uuid, p_key text)
returns boolean language plpgsql security definer set search_path to '' as $$
declare v_role text;
begin
  select role into v_role from public.profiles where id=auth.uid() and is_active and deleted_at is null;
  if v_role is null or v_role not in ('owner','admin') then raise exception 'Sem permissão.'; end if;
  if p_key is null or btrim(p_key)='' then
    delete from public.payment_gateway_keys where profile_id=p_profile;
    return false;
  end if;
  insert into public.payment_gateway_keys(profile_id,mbway_key,updated_by,updated_at)
  values (p_profile,btrim(p_key),auth.uid(),now())
  on conflict (profile_id) do update set mbway_key=excluded.mbway_key,enabled=true,updated_by=excluded.updated_by,updated_at=now();
  return true;
end $$;
revoke all on function public.set_mbway_key(uuid,text) from public, anon;
grant execute on function public.set_mbway_key(uuid,text) to authenticated;

-- Quem tem MB WAY ativo (sem expor a chave). Staff vê todos; aluno só os seus professores.
create or replace function public.mbway_enabled_owners()
returns setof uuid language sql stable security definer set search_path to '' as $$
  select k.profile_id from public.payment_gateway_keys k
  where k.enabled and (
    exists(select 1 from public.profiles p where p.id=auth.uid() and p.role in ('owner','admin','trainer') and p.is_active)
    or exists(select 1 from public.student_payments sp join public.student_profiles s on s.id=sp.student_id
              where s.profile_id=auth.uid() and sp.owner_id=k.profile_id)
  )
$$;
revoke all on function public.mbway_enabled_owners() from public, anon;
grant execute on function public.mbway_enabled_owners() to authenticated;

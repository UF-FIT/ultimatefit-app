-- Código de cliente por PT (QR) + pedidos de adesão aprovados pelo PT

create table if not exists public.trainer_join_codes (
  trainer_id uuid primary key references public.trainer_profiles(id) on delete cascade,
  code text not null unique check (code ~ '^[A-Z]{2,4}-[A-Z0-9]{3}$'),
  created_at timestamptz not null default now()
);
alter table public.trainer_join_codes enable row level security;

create table if not exists public.join_requests (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references public.trainer_profiles(id) on delete cascade,
  code text not null,
  profile_id uuid not null unique references public.profiles(id) on delete cascade,
  full_name text not null,
  email text not null,
  phone text,
  birth_date date,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid references public.profiles(id)
);
create index if not exists join_requests_trainer_status on public.join_requests (trainer_id, status);
alter table public.join_requests enable row level security;

-- Gera um código do tipo RUI-7K2 (sem letras/números ambíguos)
create or replace function public._new_join_code(p_trainer uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_prefix text;
  v_code text;
  v_chars constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
begin
  select upper(left(regexp_replace(translate(coalesce(nullif(p.first_name,''), split_part(p.full_name,' ',1), 'UF'),
           'áàâãäéèêëíìîïóòôõöúùûüçÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ','aaaaaeeeeiiiiooooouuuucAAAAAEEEEIIIIOOOOOUUUUC'),'[^A-Za-z]','','g'),3))
    into v_prefix
    from public.trainer_profiles tp join public.profiles p on p.id = tp.profile_id
   where tp.id = p_trainer;
  if v_prefix is null or length(v_prefix) < 2 then v_prefix := 'UF'; end if;
  loop
    v_code := v_prefix || '-' ||
      substr(v_chars, 1 + floor(random()*length(v_chars))::int, 1) ||
      substr(v_chars, 1 + floor(random()*length(v_chars))::int, 1) ||
      substr(v_chars, 1 + floor(random()*length(v_chars))::int, 1);
    exit when not exists (select 1 from public.trainer_join_codes where code = v_code);
  end loop;
  return v_code;
end $$;
revoke all on function public._new_join_code(uuid) from public, anon, authenticated;

-- Código do PT autenticado (cria se ainda não existir)
create or replace function public.my_join_code()
returns text language plpgsql security definer set search_path = '' as $$
declare v_trainer uuid := public.current_trainer_id(); v_code text;
begin
  if v_trainer is null then raise exception 'Apenas professores têm código de cliente.'; end if;
  select code into v_code from public.trainer_join_codes where trainer_id = v_trainer;
  if v_code is null then
    v_code := public._new_join_code(v_trainer);
    insert into public.trainer_join_codes(trainer_id, code) values (v_trainer, v_code);
  end if;
  return v_code;
end $$;

create or replace function public.regenerate_join_code()
returns text language plpgsql security definer set search_path = '' as $$
declare v_trainer uuid := public.current_trainer_id(); v_code text;
begin
  if v_trainer is null then raise exception 'Apenas professores têm código de cliente.'; end if;
  v_code := public._new_join_code(v_trainer);
  insert into public.trainer_join_codes(trainer_id, code, created_at) values (v_trainer, v_code, now())
  on conflict (trainer_id) do update set code = excluded.code, created_at = now();
  return v_code;
end $$;

-- Página pública: valida o código e devolve só o nome do PT
create or replace function public.join_code_trainer(p_code text)
returns table(trainer_name text) language sql stable security definer set search_path = '' as $$
  select p.full_name
    from public.trainer_join_codes c
    join public.trainer_profiles tp on tp.id = c.trainer_id
    join public.profiles p on p.id = tp.profile_id
   where c.code = upper(btrim(p_code)) and p.is_active and p.deleted_at is null
$$;

-- Estado do pedido do próprio utilizador (conta ainda inativa)
create or replace function public.my_join_request()
returns table(status text, trainer_name text, created_at timestamptz) language sql stable security definer set search_path = '' as $$
  select r.status, p.full_name, r.created_at
    from public.join_requests r
    join public.trainer_profiles tp on tp.id = r.trainer_id
    join public.profiles p on p.id = tp.profile_id
   where r.profile_id = auth.uid()
$$;

-- Pedidos pendentes visíveis para o staff (PT vê os seus; admins veem todos)
create or replace function public.pending_join_requests()
returns table(id uuid, trainer_id uuid, trainer_name text, full_name text, email text, phone text, birth_date date, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select r.id, r.trainer_id, p.full_name, r.full_name, r.email, r.phone, r.birth_date, r.created_at
    from public.join_requests r
    join public.trainer_profiles tp on tp.id = r.trainer_id
    join public.profiles p on p.id = tp.profile_id
   where r.status = 'pending'
     and (public.is_admin() or public.is_owner() or r.trainer_id = public.current_trainer_id())
   order by r.created_at
$$;

revoke all on function public.my_join_code() from public, anon;
revoke all on function public.regenerate_join_code() from public, anon;
revoke all on function public.my_join_request() from public, anon;
revoke all on function public.pending_join_requests() from public, anon;
grant execute on function public.my_join_code(), public.regenerate_join_code(), public.my_join_request(), public.pending_join_requests() to authenticated;
grant execute on function public.join_code_trainer(text) to anon, authenticated;

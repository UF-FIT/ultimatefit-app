-- ULTIMATE FIT APP
-- Pilates: aulas, professor por aula e pagamento ao professor ligado ao encontro de contas.
-- - studio_pilates_settings: dia/hora habituais, professor e valor por aula por omissão.
-- - studio_pilates_classes: cada aula (prevista, dada ou cancelada), com professor e valor próprios
--   (permite substituições com outro valor).
-- - studio_financial_records ganha source/source_ref: o pagamento ao professor de cada mês é um
--   registo de despesa sincronizado a partir das aulas dadas (pendente até ser marcado como pago).

begin;

create table if not exists public.studio_pilates_settings (
  owner_id uuid primary key references public.profiles(id) on delete cascade,
  weekday smallint not null default 3 check (weekday between 0 and 6), -- 0 = domingo, 3 = quarta
  start_time time not null default '18:40',
  teacher_name text not null default 'Diana',
  rate_cents integer not null default 2000 check (rate_cents >= 0),
  updated_at timestamptz not null default now()
);

create table if not exists public.studio_pilates_classes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  class_date date not null,
  start_time time not null default '18:40',
  teacher_name text not null,
  rate_cents integer not null check (rate_cents >= 0),
  status text not null default 'planned' check (status in ('planned','given','cancelled')),
  attendees smallint check (attendees is null or attendees >= 0),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, class_date, start_time)
);
create index if not exists studio_pilates_classes_owner_date_idx on public.studio_pilates_classes (owner_id, class_date);

alter table public.studio_financial_records add column if not exists source text;
alter table public.studio_financial_records add column if not exists source_ref text;
create unique index if not exists studio_financial_records_source_unique
  on public.studio_financial_records (owner_id, source, source_ref, period)
  where source is not null and status <> 'cancelled';

alter table public.studio_pilates_settings enable row level security;
alter table public.studio_pilates_classes enable row level security;

drop policy if exists studio_pilates_settings_admins_all on public.studio_pilates_settings;
create policy studio_pilates_settings_admins_all on public.studio_pilates_settings for all to authenticated
  using ((select public.studio_can_access()) and owner_id = (select public.studio_workspace_id()))
  with check ((select public.studio_can_access()) and owner_id = (select public.studio_workspace_id()));

drop policy if exists studio_pilates_classes_admins_all on public.studio_pilates_classes;
create policy studio_pilates_classes_admins_all on public.studio_pilates_classes for all to authenticated
  using ((select public.studio_can_access()) and owner_id = (select public.studio_workspace_id()))
  with check ((select public.studio_can_access()) and owner_id = (select public.studio_workspace_id()));

grant select, insert, update, delete on public.studio_pilates_settings, public.studio_pilates_classes to authenticated;

-- Cria as aulas previstas do mês no dia/hora habituais (sem duplicar).
create or replace function public.studio_pilates_plan_month(p_month date)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
  v_set public.studio_pilates_settings;
  v_count integer;
begin
  if auth.uid() is null or not public.studio_can_access() then
    raise exception 'Sem permissão para gerir o estúdio.' using errcode = '42501';
  end if;
  if p_month is null or extract(day from p_month) <> 1 then raise exception 'Mês inválido.'; end if;
  v_owner := public.studio_workspace_id();
  insert into public.studio_pilates_settings (owner_id) values (v_owner) on conflict (owner_id) do nothing;
  select * into v_set from public.studio_pilates_settings where owner_id = v_owner;

  insert into public.studio_pilates_classes (owner_id, class_date, start_time, teacher_name, rate_cents)
  select v_owner, d::date, v_set.start_time, v_set.teacher_name, v_set.rate_cents
  from generate_series(p_month, (p_month + interval '1 month - 1 day')::date, interval '1 day') d
  where extract(dow from d) = v_set.weekday
  on conflict (owner_id, class_date, start_time) do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- Sincroniza o pagamento a cada professor no mês: soma das aulas dadas.
-- Registo pendente é atualizado; registo já pago não é alterado.
create or replace function public.studio_pilates_sync_payouts(p_month date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
  v_row record;
  v_last date;
begin
  if auth.uid() is null or not public.studio_can_access() then
    raise exception 'Sem permissão para gerir o estúdio.' using errcode = '42501';
  end if;
  if p_month is null or extract(day from p_month) <> 1 then raise exception 'Mês inválido.'; end if;
  v_owner := public.studio_workspace_id();
  v_last := (p_month + interval '1 month - 1 day')::date;

  for v_row in
    select t.teacher_name, coalesce(sum(c.rate_cents) filter (where c.status = 'given'), 0) as total,
           count(c.id) filter (where c.status = 'given') as given
    from (
      select distinct teacher_name from public.studio_pilates_classes
      where owner_id = v_owner and class_date between p_month and v_last
      union
      select source_ref from public.studio_financial_records
      where owner_id = v_owner and source = 'pilates_teacher' and period = p_month and status <> 'cancelled'
    ) t
    left join public.studio_pilates_classes c
      on c.owner_id = v_owner and c.teacher_name = t.teacher_name and c.class_date between p_month and v_last
    group by t.teacher_name
  loop
    if v_row.total > 0 then
      insert into public.studio_financial_records
        (owner_id, direction, category, description, amount_cents, period, due_on, status, request_id, source, source_ref, expense_paid_by)
      values
        (v_owner, 'expense', 'salary',
         'Aulas de Pilates · ' || v_row.teacher_name || ' (' || v_row.given || case when v_row.given = 1 then ' aula)' else ' aulas)' end,
         v_row.total, p_month, v_last, 'pending', gen_random_uuid(), 'pilates_teacher', v_row.teacher_name, 'studio')
      on conflict (owner_id, source, source_ref, period) where source is not null and status <> 'cancelled'
      do update set amount_cents = excluded.amount_cents, description = excluded.description, updated_at = now()
      where public.studio_financial_records.status = 'pending';
    else
      update public.studio_financial_records
      set status = 'cancelled', updated_at = now()
      where owner_id = v_owner and source = 'pilates_teacher' and source_ref = v_row.teacher_name
        and period = p_month and status = 'pending';
    end if;
  end loop;
end;
$$;

revoke all on function public.studio_pilates_plan_month(date) from public, anon;
revoke all on function public.studio_pilates_sync_payouts(date) from public, anon;
grant execute on function public.studio_pilates_plan_month(date) to authenticated;
grant execute on function public.studio_pilates_sync_payouts(date) to authenticated;

-- O pagamento de novembro à Diana passa a ser reconhecido como pagamento ao professor de Pilates.
update public.studio_financial_records
set source = 'pilates_teacher', source_ref = 'Diana'
where id = '4ddc3dc6-28c4-488f-bce0-ffced14e8e41' and source is null;

commit;

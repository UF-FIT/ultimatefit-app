-- Meses passados não recebem aulas automáticas (evita aulas "previstas" fictícias em meses já fechados).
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
  if p_month < date_trunc('month', (now() at time zone 'Europe/Lisbon'))::date then
    return 0;
  end if;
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

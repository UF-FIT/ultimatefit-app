-- Modo treinador (o PT regista o treino do aluno), observações do aluno por exercício
-- e exercício alternativo nos planos.

alter table public.workout_runs add column if not exists led_by uuid references public.profiles(id);
-- sem chave estrangeira de propósito: uma segunda ligação a exercise_library tornaria ambígua a leitura dos planos na app
alter table public.workout_items add column if not exists alternative_exercise_id uuid;

create table if not exists public.workout_exercise_notes (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.workout_runs(id) on delete cascade,
  completion_id uuid references public.workout_completions(id) on delete set null,
  student_id uuid not null references public.student_profiles(id) on delete cascade,
  plan_id uuid,
  session_id uuid,
  workout_item_id uuid,
  exercise_name text not null,
  note text not null check (char_length(note) between 1 and 1000),
  completed_on date not null default current_date,
  created_at timestamptz not null default now()
);
create index if not exists workout_exercise_notes_student on public.workout_exercise_notes (student_id, completed_on desc);
alter table public.workout_exercise_notes enable row level security;
drop policy if exists workout_exercise_notes_select on public.workout_exercise_notes;
create policy workout_exercise_notes_select on public.workout_exercise_notes for select using (public.can_view_student(student_id));

-- Quem pode conduzir (registar) o treino de um aluno: o seu PT com gestão de planos, ou um administrador.
create or replace function public.can_lead_workout(target_student_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select target_student_id is not null and (public.is_admin() or public.can_manage_workout_student(target_student_id));
$$;
revoke all on function public.can_lead_workout(uuid) from public, anon;
grant execute on function public.can_lead_workout(uuid) to authenticated;

create or replace function public.can_record_workout_completion(target_student_id uuid, requested_source text)
returns boolean language sql stable security definer set search_path = '' as $$
  select case
    when target_student_id is null then false
    when requested_source = 'student' then target_student_id = public.current_student_id()
    when requested_source = 'trainer' then public.can_lead_workout(target_student_id)
    else false
  end;
$$;

-- Verifica se o utilizador atual pode mexer num treino em curso.
create or replace function public._workout_run_guard(run_student uuid, run_led_by uuid)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if run_led_by is not null then
    if run_student = public.current_student_id() then
      raise exception 'O teu treinador está a registar este treino. Vais vê-lo no teu histórico quando terminar.';
    end if;
    if not public.can_lead_workout(run_student) then
      raise exception 'Sem permissão para alterar este treino.';
    end if;
  elsif run_student is distinct from public.current_student_id() then
    raise exception 'Sem permissão para alterar este treino.';
  end if;
end $$;
revoke all on function public._workout_run_guard(uuid, uuid) from public, anon, authenticated;

create or replace function public.start_workout_run(target_student_id uuid, target_plan_id uuid, target_session_id uuid, target_state jsonb default '{}'::jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor_id uuid := auth.uid();
  is_self boolean;
  is_lead boolean;
  existing record;
  run_id uuid;
  plan_title_value text;
  session_title_value text;
begin
  if actor_id is null then raise exception 'Sessão inválida.'; end if;
  if target_student_id is null or target_plan_id is null or target_session_id is null then raise exception 'Treino inválido.'; end if;
  if target_state is null or jsonb_typeof(target_state) <> 'object' then raise exception 'Estado inicial do treino inválido.'; end if;

  is_self := target_student_id = public.current_student_id();
  is_lead := not coalesce(is_self, false) and public.can_lead_workout(target_student_id);
  if not coalesce(is_self, false) and not is_lead then
    raise exception 'Só podes iniciar o teu próprio treino.';
  end if;

  select wr.id, wr.led_by, wr.session_id into existing
  from public.workout_runs wr
  where wr.student_id = target_student_id and wr.status = 'active'
  order by wr.started_at desc limit 1;

  if existing.id is not null then
    if is_self then
      if existing.led_by is not null then
        raise exception 'O teu treinador está a registar este treino. Vais vê-lo no teu histórico quando terminar.';
      end if;
      return existing.id;
    end if;
    -- Modo treinador: retoma o mesmo treino ou substitui um treino diferente que estava aberto.
    if existing.session_id = target_session_id then
      update public.workout_runs set led_by = actor_id, updated_at = now() where id = existing.id;
      return existing.id;
    end if;
    update public.workout_runs
       set status = 'cancelled', cancelled_at = now(), ended_at = now(),
           summary = coalesce(summary, '{}'::jsonb) || jsonb_build_object('cancelled', true, 'replaced_by_trainer', true),
           updated_at = now()
     where id = existing.id;
  end if;

  select wp.title, ws.title into plan_title_value, session_title_value
  from public.workout_plans wp join public.workout_sessions ws on ws.plan_id = wp.id
  where wp.id = target_plan_id and wp.student_id = target_student_id and wp.status = 'published' and ws.id = target_session_id
  limit 1;
  if plan_title_value is null then raise exception 'Este treino não está disponível para o aluno.'; end if;

  insert into public.workout_runs (
    student_id, plan_id, session_id, status, mode, workout_date,
    plan_title, session_title, current_activity_index, state, created_by, led_by
  ) values (
    target_student_id, target_plan_id, target_session_id, 'active', 'guided', current_date,
    plan_title_value, session_title_value, 0, target_state, actor_id, case when is_lead then actor_id end
  ) returning id into run_id;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
  values (actor_id, 'start_workout_run', 'workout_run', run_id,
    jsonb_build_object('student_id', target_student_id, 'plan_id', target_plan_id, 'session_id', target_session_id, 'trainer_mode', is_lead));
  return run_id;
end $$;

create or replace function public.save_workout_run_state(target_run_id uuid, target_mode text, target_current_activity_index integer, target_state jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  actor_id uuid := auth.uid();
  run_row record;
  clean_mode text := lower(coalesce(target_mode,'guided'));
begin
  if actor_id is null then raise exception 'Sessão inválida.'; end if;
  if clean_mode not in ('guided','simplified') then raise exception 'Modo de treino inválido.'; end if;
  if target_current_activity_index is null or target_current_activity_index < 0 then raise exception 'Atividade atual inválida.'; end if;
  if target_state is null or jsonb_typeof(target_state) <> 'object' then raise exception 'Estado do treino inválido.'; end if;

  select wr.student_id, wr.led_by into run_row from public.workout_runs wr
  where wr.id = target_run_id and wr.status = 'active' for update;
  if run_row.student_id is null then raise exception 'Treino em curso não encontrado.'; end if;
  perform public._workout_run_guard(run_row.student_id, run_row.led_by);

  update public.workout_runs
     set mode = clean_mode, current_activity_index = target_current_activity_index, state = target_state, updated_at = now()
   where id = target_run_id;
  return true;
end $$;

create or replace function public.cancel_workout_run(target_run_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  actor_id uuid := auth.uid();
  run_row record;
begin
  if actor_id is null then raise exception 'Sessão inválida.'; end if;
  select wr.student_id, wr.led_by into run_row from public.workout_runs wr
  where wr.id = target_run_id and wr.status = 'active' for update;
  if run_row.student_id is null then raise exception 'Treino em curso não encontrado.'; end if;
  perform public._workout_run_guard(run_row.student_id, run_row.led_by);

  update public.workout_runs
     set status = 'cancelled', cancelled_at = now(), ended_at = now(),
         summary = coalesce(summary, '{}'::jsonb) || jsonb_build_object('cancelled', true), updated_at = now()
   where id = target_run_id;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
  values (actor_id, 'cancel_workout_run', 'workout_run', target_run_id, jsonb_build_object('student_id', run_row.student_id));
  return true;
end $$;

create or replace function public.complete_workout_run(target_run_id uuid, target_state jsonb, target_summary jsonb default '{}'::jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor_id uuid := auth.uid();
  run_row public.workout_runs%rowtype;
  completion_id uuid;
  activity jsonb;
  set_entry jsonb;
  item_id uuid;
  item_row record;
  set_index_value integer;
  reps_value integer;
  weight_value numeric;
  note_value text;
  use_alt boolean;
  ex_id uuid;
  ex_name text;
  ex_group text;
begin
  if actor_id is null then raise exception 'Sessão inválida.'; end if;
  if target_state is null or jsonb_typeof(target_state) <> 'object' then raise exception 'Estado final do treino inválido.'; end if;
  if target_summary is null or jsonb_typeof(target_summary) <> 'object' then target_summary := '{}'::jsonb; end if;

  select * into run_row from public.workout_runs wr where wr.id = target_run_id for update;
  if run_row.id is null then raise exception 'Treino em curso não encontrado.'; end if;
  perform public._workout_run_guard(run_row.student_id, run_row.led_by);

  if run_row.status = 'completed' then
    select wc.id into completion_id from public.workout_completions wc
    where wc.student_id = run_row.student_id and wc.completed_on = run_row.workout_date;
    if completion_id is null then raise exception 'A conclusão deste treino não foi encontrada. Contacta o professor.'; end if;
    return completion_id;
  end if;
  if run_row.status <> 'active' then raise exception 'Este treino já não está ativo.'; end if;

  completion_id := public.record_workout_completion(
    run_row.student_id, run_row.plan_id, run_row.session_id, run_row.workout_date,
    case when run_row.led_by is not null then 'trainer' else 'student' end,
    case when run_row.led_by is not null then 'Registado pelo treinador (modo treinador)' end
  );

  delete from public.workout_run_set_results where run_id = target_run_id;
  delete from public.workout_exercise_notes where run_id = target_run_id;

  for activity in select value from jsonb_array_elements(coalesce(target_state->'activities','[]'::jsonb))
  loop
    begin
      item_id := nullif(activity->>'workoutItemId','')::uuid;
    exception when others then item_id := null;
    end;

    select wi.id, wi.exercise_id, wi.alternative_exercise_id, wi.custom_exercise_name,
           el.name as exercise_name, el.muscle_group, alt.name as alt_name, alt.muscle_group as alt_group
      into item_row
      from public.workout_items wi
      join public.workout_blocks wb on wb.id = wi.block_id
      join public.workout_sessions ws on ws.id = wb.session_id
      left join public.exercise_library el on el.id = wi.exercise_id
      left join public.exercise_library alt on alt.id = wi.alternative_exercise_id
     where wi.id = item_id and ws.id = run_row.session_id and ws.plan_id = run_row.plan_id
     limit 1;

    use_alt := coalesce((activity->>'useAlternative')::boolean, false) and item_row.alternative_exercise_id is not null;
    ex_id := case when use_alt then item_row.alternative_exercise_id else item_row.exercise_id end;
    ex_name := coalesce(nullif(btrim(case when use_alt then item_row.alt_name else coalesce(item_row.exercise_name, item_row.custom_exercise_name) end),''), nullif(btrim(activity->>'name'),''), 'Exercício');
    ex_group := coalesce(nullif(btrim(case when use_alt then item_row.alt_group else item_row.muscle_group end),''), 'Outro');

    -- Observação do aluno (só quando é o próprio aluno a treinar)
    note_value := nullif(btrim(left(coalesce(activity->>'studentNote',''), 1000)),'');
    if note_value is not null and run_row.led_by is null then
      insert into public.workout_exercise_notes (run_id, completion_id, student_id, plan_id, session_id, workout_item_id, exercise_name, note, completed_on)
      values (target_run_id, completion_id, run_row.student_id, run_row.plan_id, run_row.session_id, item_row.id, ex_name || case when use_alt then ' (alternativa)' else '' end, note_value, run_row.workout_date);
    end if;

    if coalesce(activity->>'status','pending') <> 'completed' then continue; end if;
    if item_row.id is null or ex_id is null then continue; end if;

    for set_entry in select value from jsonb_array_elements(coalesce(activity->'sets','[]'::jsonb))
    loop
      if coalesce((set_entry->>'completed')::boolean, false) is not true then continue; end if;
      begin
        set_index_value := greatest(1, least(100, coalesce((set_entry->>'index')::integer, 1)));
      exception when others then set_index_value := 1;
      end;
      begin
        reps_value := nullif(set_entry->>'reps','')::integer;
      exception when others then reps_value := null;
      end;
      if reps_value is null or reps_value < 1 then continue; end if;
      reps_value := least(reps_value, 1000);
      begin
        weight_value := nullif(replace(set_entry->>'weightKg', ',', '.'),'')::numeric;
      exception when others then weight_value := null;
      end;
      if weight_value is not null and (weight_value < 0 or weight_value > 2000) then weight_value := null; end if;

      insert into public.workout_run_set_results (
        run_id, student_id, plan_id, session_id, workout_item_id, exercise_id,
        exercise_name, muscle_group, set_index, reps_completed, weight_kg, completed_on
      ) values (
        target_run_id, run_row.student_id, run_row.plan_id, run_row.session_id, item_row.id, ex_id,
        ex_name, ex_group, set_index_value, reps_value, weight_value, run_row.workout_date
      )
      on conflict (run_id, workout_item_id, set_index) where workout_item_id is not null
      do update set reps_completed = excluded.reps_completed, weight_kg = excluded.weight_kg,
                    exercise_id = excluded.exercise_id, exercise_name = excluded.exercise_name;
    end loop;
  end loop;

  update public.workout_runs
     set status = 'completed', ended_at = now(),
         current_activity_index = coalesce((target_state->>'currentIndex')::integer, current_activity_index),
         state = target_state, summary = target_summary, updated_at = now()
   where id = target_run_id;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
  values (actor_id, 'complete_workout_run', 'workout_run', target_run_id,
    jsonb_build_object('student_id', run_row.student_id, 'plan_id', run_row.plan_id, 'session_id', run_row.session_id,
                       'completion_id', completion_id, 'trainer_mode', run_row.led_by is not null));
  return completion_id;
end $$;

-- save_workout_plan: grava também o exercício alternativo de cada item.
do $$
declare d text; n text;
begin
  d := pg_get_functiondef('public.save_workout_plan(jsonb)'::regprocedure);
  n := replace(d, 'rest_seconds, tempo, load_text, rpe, notes', 'rest_seconds, tempo, load_text, rpe, notes, alternative_exercise_id');
  n := replace(n, 'nullif(btrim(coalesce(item_payload->>''notes'','''')),'''')',
                  'nullif(btrim(coalesce(item_payload->>''notes'','''')),''''), nullif(item_payload->>''alternativeExerciseId'','''')::uuid');
  if n = d or position('alternativeExerciseId' in n) = 0 or position('notes, alternative_exercise_id' in n) = 0 then
    raise exception 'save_workout_plan: não foi possível aplicar a alteração';
  end if;
  execute n;
end $$;

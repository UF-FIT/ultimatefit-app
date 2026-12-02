-- ULTIMATE FIT APP
-- Desempenho e correções de RLS (revisão de 2 de dezembro de 2026).
-- 1. Índices nas chaves estrangeiras usadas em consultas (treino, cargas, PAR-Q, comunicações).
-- 2. Remove um índice duplicado em nutrition_documents.
-- 3. Políticas de inserção: auth.uid() avaliado uma vez por consulta e
--    correção da verificação de dono do plano em workout_exercise_loads
--    (comparava wp.student_id consigo próprio, ficando sempre verdadeira).

begin;

create index if not exists email_campaign_recipients_contact_idx on public.email_campaign_recipients (contact_id);
create index if not exists email_campaign_recipients_student_idx on public.email_campaign_recipients (student_id);
create index if not exists physical_assessments_assessor_idx on public.physical_assessments (assessor_profile_id);
create index if not exists pt_sessions_copied_from_idx on public.pt_sessions (copied_from);
create index if not exists student_invitations_auth_user_idx on public.student_invitations (auth_user_id);
create index if not exists student_parq_submissions_respondent_idx on public.student_parq_submissions (respondent_profile_id);
create index if not exists student_parq_submissions_version_idx on public.student_parq_submissions (version_id);
create index if not exists workout_blocks_block_type_idx on public.workout_blocks (block_type);
create index if not exists workout_exercise_loads_completion_idx on public.workout_exercise_loads (completion_id);
create index if not exists workout_exercise_loads_exercise_idx on public.workout_exercise_loads (exercise_id);
create index if not exists workout_exercise_loads_plan_idx on public.workout_exercise_loads (plan_id);
create index if not exists workout_exercise_loads_session_idx on public.workout_exercise_loads (session_id);
create index if not exists workout_exercise_loads_item_idx on public.workout_exercise_loads (workout_item_id);
create index if not exists workout_run_set_results_exercise_idx on public.workout_run_set_results (exercise_id);
create index if not exists workout_run_set_results_plan_idx on public.workout_run_set_results (plan_id);
create index if not exists workout_run_set_results_session_idx on public.workout_run_set_results (session_id);
create index if not exists workout_run_set_results_item_idx on public.workout_run_set_results (workout_item_id);
create index if not exists workout_runs_session_idx on public.workout_runs (session_id);

drop index if exists public.nutrition_documents_student_history_idx;

drop policy if exists nutrition_consultation_requests_insert_own on public.nutrition_consultation_requests;
create policy nutrition_consultation_requests_insert_own
  on public.nutrition_consultation_requests
  for insert to authenticated
  with check (student_id = public.current_student_id() and requested_by = (select auth.uid()));

drop policy if exists workout_exercise_loads_insert_own_student on public.workout_exercise_loads;
create policy workout_exercise_loads_insert_own_student
  on public.workout_exercise_loads
  for insert to authenticated
  with check (
    source = 'student'
    and created_by = (select auth.uid())
    and exists (
      select 1 from public.student_profiles sp
      where sp.id = workout_exercise_loads.student_id
        and sp.profile_id = (select auth.uid())
        and sp.status = 'active'::public.student_status
        and sp.deleted_at is null
        and sp.archived_at is null
    )
    and exists (
      select 1
      from public.workout_items wi
      join public.workout_blocks wb on wb.id = wi.block_id
      join public.workout_sessions ws on ws.id = wb.session_id
      join public.workout_plans wp on wp.id = ws.plan_id
      where wi.id = workout_exercise_loads.workout_item_id
        and wp.student_id = workout_exercise_loads.student_id
    )
  );

commit;

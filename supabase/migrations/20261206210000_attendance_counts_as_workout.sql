-- Presença marcada na agenda conta automaticamente como treino feito (calendário de consistência do aluno).
-- - Ao marcar "presente": cria o registo do dia (se o aluno ainda não tiver treino registado nesse dia).
-- - Ao desfazer a presença ou apagar a sessão: apaga só o registo criado automaticamente pela agenda.
alter table public.workout_completions add column if not exists agenda_session_id uuid references public.pt_sessions(id) on delete set null;
create index if not exists workout_completions_agenda_session_idx on public.workout_completions (agenda_session_id) where agenda_session_id is not null;

create or replace function public.pt_attendance_sync_workout()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_day date;
begin
  if tg_op in ('UPDATE','DELETE') and old.status = 'present'
     and (tg_op = 'DELETE' or new.status <> 'present' or new.student_id <> old.student_id) then
    delete from public.workout_completions
    where agenda_session_id = old.session_id and student_id = old.student_id;
  end if;

  if tg_op in ('INSERT','UPDATE') and new.status = 'present'
     and (tg_op = 'INSERT' or old.status is distinct from 'present' or new.student_id <> old.student_id) then
    select (s.starts_at at time zone 'Europe/Lisbon')::date into v_day from public.pt_sessions s where s.id = new.session_id;
    if v_day is not null and v_day <= (now() at time zone 'Europe/Lisbon')::date then
      insert into public.workout_completions (student_id, completed_on, source, notes, created_by, agenda_session_id)
      values (new.student_id, v_day, 'trainer', 'Presença na agenda', coalesce(auth.uid(), new.owner_id), new.session_id)
      on conflict (student_id, completed_on) do nothing;
    end if;
  end if;
  return coalesce(new, old);
end;
$$;
revoke all on function public.pt_attendance_sync_workout() from public, anon, authenticated;

drop trigger if exists pt_attendance_sync_workout on public.pt_attendance;
create trigger pt_attendance_sync_workout
after insert or update of status, student_id or delete on public.pt_attendance
for each row execute function public.pt_attendance_sync_workout();

-- Presenças já marcadas passam a contar como treino (sem duplicar dias já registados).
insert into public.workout_completions (student_id, completed_on, source, notes, created_by, agenda_session_id)
select distinct on (a.student_id, (s.starts_at at time zone 'Europe/Lisbon')::date)
  a.student_id, (s.starts_at at time zone 'Europe/Lisbon')::date, 'trainer', 'Presença na agenda', a.owner_id, a.session_id
from public.pt_attendance a
join public.pt_sessions s on s.id = a.session_id
where a.status = 'present' and (s.starts_at at time zone 'Europe/Lisbon')::date <= (now() at time zone 'Europe/Lisbon')::date
order by a.student_id, (s.starts_at at time zone 'Europe/Lisbon')::date, s.starts_at
on conflict (student_id, completed_on) do nothing;

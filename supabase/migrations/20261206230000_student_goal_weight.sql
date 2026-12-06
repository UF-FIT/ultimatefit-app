-- Peso objetivo do aluno (régua "O teu objetivo" no Início do aluno), definido pelo professor.
alter table public.student_profiles add column if not exists goal_weight_kg numeric(5,1) check (goal_weight_kg is null or goal_weight_kg between 25 and 300);

create or replace function public.set_student_goal_weight(p_student uuid, p_weight numeric)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_student is null or not public.can_manage_student(p_student) then
    raise exception 'Sem permissão para alterar o objetivo deste aluno.' using errcode = '42501';
  end if;
  if p_weight is not null and (p_weight < 25 or p_weight > 300) then
    raise exception 'Indica um peso entre 25 e 300 kg.';
  end if;
  update public.student_profiles set goal_weight_kg = round(p_weight, 1), updated_at = now() where id = p_student;
end;
$$;
revoke all on function public.set_student_goal_weight(uuid, numeric) from public, anon;
grant execute on function public.set_student_goal_weight(uuid, numeric) to authenticated;

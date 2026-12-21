-- Assiduidade: contagens por aluno e por mês (presenças, faltas, por registar, por vir)
-- e packs em curso. SECURITY INVOKER: as políticas RLS de pt_attendance/pt_packs
-- limitam os dados aos alunos que o utilizador pode ver (igual a pt_snapshot).
create or replace function public.pt_attendance_summary(p_from date, p_to date)
returns jsonb
language sql
stable
set search_path to ''
as $$
 select jsonb_build_object(
  'months', coalesce((select jsonb_agg(x) from (
    select a.student_id,
      to_char(date_trunc('month', s.starts_at at time zone 'Europe/Lisbon'),'YYYY-MM') as month,
      count(distinct a.session_id) filter (where a.status='present') as present,
      count(distinct a.session_id) filter (where a.status='absent') as absent,
      count(distinct a.session_id) filter (where a.status='booked' and s.starts_at<now()) as unregistered,
      count(distinct a.session_id) filter (where a.status='booked' and s.starts_at>=now()) as upcoming
    from public.pt_attendance a join public.pt_sessions s on s.id=a.session_id
    where (s.starts_at at time zone 'Europe/Lisbon')::date>=p_from
      and (s.starts_at at time zone 'Europe/Lisbon')::date<p_to
    group by 1,2) x),'[]'::jsonb),
  'packs', coalesce((select jsonb_agg(y) from (
    select p.student_id, p.total,
      (select count(distinct a.session_id) from public.pt_attendance a where a.pack_id=p.id and a.deduct) as used
    from public.pt_packs p
    left join public.student_payments pay on pay.id=p.payment_id
    where coalesce(pay.status,'') <> 'cancelled') y
    where y.used<y.total),'[]'::jsonb)
 );
$$;
grant execute on function public.pt_attendance_summary(date,date) to authenticated;
revoke execute on function public.pt_attendance_summary(date,date) from anon, public;

create or replace function public.pt_delete_session(p_session uuid,p_version integer)
returns void
language plpgsql
security definer
set search_path=''
as $function$
declare target public.pt_sessions;
begin
 if not public.payment_can_manage() then
  raise exception 'Sem permissão.' using errcode='42501';
 end if;

 perform pg_advisory_xact_lock(hashtextextended('pt:'||auth.uid()::text,0));

 select * into target
 from public.pt_sessions
 where id=p_session
 for update;

 if not found or target.owner_id<>auth.uid() then
  raise exception 'Sem permissão.' using errcode='42501';
 end if;

 if target.version is distinct from p_version then
  raise exception 'A sessão mudou. Atualiza a agenda antes de eliminar.';
 end if;

 if exists(select 1 from public.pt_attendance where session_id=p_session and owner_id<>auth.uid()) then
  raise exception 'Sem permissão.' using errcode='42501';
 end if;

 if exists(select 1 from public.pt_sessions where copied_from=p_session) then
  raise exception 'Esta sessão originou uma cópia. Elimina primeiro a sessão copiada.';
 end if;

 if exists(
  select 1 from public.pt_attendance
  where session_id=p_session
   and (status in ('present','absent') or deduct)
 ) then
  raise exception 'Esta sessão tem presenças, faltas ou créditos utilizados e não pode ser eliminada.';
 end if;

 insert into public.pt_attendance_audit(actor_id,before_data,after_data)
 select auth.uid(),to_jsonb(a),jsonb_build_object(
  'operation','session_deleted',
  'session_id',p_session,
  'session_starts_at',target.starts_at,
  'deleted_at',now()
 )
 from public.pt_attendance a
 where a.session_id=p_session and a.owner_id=auth.uid();

 delete from public.pt_attendance
 where session_id=p_session and owner_id=auth.uid();

 delete from public.pt_sessions
 where id=p_session and owner_id=auth.uid();

 if not found then
  raise exception 'Sessão não encontrada ou sem permissão.' using errcode='42501';
 end if;
end
$function$;

revoke all on function public.pt_delete_session(uuid,integer) from public,anon;
grant execute on function public.pt_delete_session(uuid,integer) to authenticated;

-- Nutrição passa a ser uma secção que o professor liga/desliga por aluno (desligada por omissão).
alter table public.student_profiles add column if not exists nutrition_enabled boolean not null default false;

create or replace function public.get_student_module_permissions(p_student uuid)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare result jsonb; v_nutrition boolean;
begin
 if p_student is null or not public.payment_can_manage(p_student) then raise exception 'Sem permissão para gerir os acessos deste aluno.' using errcode='42501'; end if;
 select nutrition_enabled into v_nutrition from public.student_profiles where id=p_student;
 select jsonb_build_object('agenda',agenda_enabled,'payments',payments_enabled,'invoice',invoice_enabled) into result
 from public.student_module_permissions where owner_id=auth.uid() and student_id=p_student;
 return coalesce(result,'{"agenda":true,"payments":true,"invoice":false}'::jsonb) || jsonb_build_object('nutrition',coalesce(v_nutrition,false));
end $function$;

drop function if exists public.set_student_module_permissions(uuid,boolean,boolean,boolean);
create or replace function public.set_student_module_permissions(p_student uuid, p_agenda boolean, p_payments boolean, p_invoice boolean default null, p_nutrition boolean default null)
returns void language plpgsql security definer set search_path to '' as $function$
begin
 if p_student is null or not public.payment_can_manage(p_student) then raise exception 'Sem permissão para gerir os acessos deste aluno.' using errcode='42501'; end if;
 if p_agenda is null or p_payments is null then raise exception 'Escolhe o acesso a cada secção.'; end if;
 insert into public.student_module_permissions(owner_id,student_id,agenda_enabled,payments_enabled,invoice_enabled)
 values(auth.uid(),p_student,p_agenda,p_payments,coalesce(p_invoice,false))
 on conflict(owner_id,student_id) do update set agenda_enabled=excluded.agenda_enabled,payments_enabled=excluded.payments_enabled,
   invoice_enabled=coalesce(p_invoice,public.student_module_permissions.invoice_enabled),updated_at=now();
 if p_nutrition is not null then update public.student_profiles set nutrition_enabled=p_nutrition where id=p_student; end if;
end $function$;
revoke all on function public.set_student_module_permissions(uuid,boolean,boolean,boolean,boolean) from public, anon;
grant execute on function public.set_student_module_permissions(uuid,boolean,boolean,boolean,boolean) to authenticated;

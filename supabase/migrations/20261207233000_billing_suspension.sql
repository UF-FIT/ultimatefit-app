-- Suspensão de mensalidades (ex.: férias): meses sem mensalidade, retoma automática.
alter table public.student_billing
  add column if not exists paused_from date,
  add column if not exists paused_until date,
  add column if not exists pause_reason text;

create or replace function public.payment_generate_month(p_month date)
 returns integer language plpgsql security definer set search_path to '' as $function$
declare v_count integer;
begin
 if not public.payment_can_manage() then raise exception 'Sem permissão.' using errcode='42501'; end if;
 if p_month is null or extract(day from p_month)<>1 then raise exception 'Mês inválido.'; end if;
 insert into public.student_payments(owner_id,student_id,kind,amount_cents,period,due_on)
 select b.owner_id,b.student_id,'monthly',b.amount_cents,p_month,
 p_month+(least(b.due_day,extract(day from (p_month+interval '1 month - 1 day'))::integer)-1)
 from public.student_billing b join public.student_profiles s on s.id=b.student_id
 where b.owner_id=auth.uid() and b.enabled and b.starts_on<=p_month and s.status='active' and s.archived_at is null
 and not (b.paused_from is not null and p_month between b.paused_from and coalesce(b.paused_until,b.paused_from))
 and public.payment_can_manage(s.id)
 on conflict(owner_id,student_id,period) where kind='monthly' and status<>'cancelled' do nothing;
 get diagnostics v_count=row_count;
 return v_count;
end $function$;

-- Suspende de p_from a p_until (meses, dia 1) e anula as mensalidades pendentes desses meses.
create or replace function public.payment_suspend_billing(p_student uuid, p_from date, p_until date, p_reason text)
 returns integer language plpgsql security definer set search_path to '' as $function$
declare v_from date := date_trunc('month', p_from)::date; v_until date := date_trunc('month', coalesce(p_until,p_from))::date;
        v_reason text := nullif(btrim(coalesce(p_reason,'')),''); v_count integer;
begin
 if not public.payment_can_manage(p_student) then raise exception 'Sem permissão para gerir este aluno.' using errcode='42501'; end if;
 if v_from is null or v_until < v_from then raise exception 'Indica um período válido.'; end if;
 if v_until > (v_from + interval '11 months') then raise exception 'A suspensão pode ter no máximo 12 meses.'; end if;
 update public.student_billing set paused_from=v_from, paused_until=v_until, pause_reason=left(v_reason,80), updated_at=now()
  where student_id=p_student and owner_id=auth.uid();
 if not found then raise exception 'Este aluno não tem mensalidade definida.'; end if;
 update public.student_payments
    set status='cancelled', description='Mensalidade suspensa' || coalesce(' — '||left(v_reason,80),''), version=version+1, updated_at=now()
  where student_id=p_student and owner_id=auth.uid() and kind='monthly' and status='pending' and period between v_from and v_until;
 get diagnostics v_count=row_count;
 return v_count;
end $function$;

create or replace function public.payment_resume_billing(p_student uuid)
 returns void language plpgsql security definer set search_path to '' as $function$
begin
 if not public.payment_can_manage(p_student) then raise exception 'Sem permissão para gerir este aluno.' using errcode='42501'; end if;
 update public.student_billing set paused_from=null, paused_until=null, pause_reason=null, updated_at=now()
  where student_id=p_student and owner_id=auth.uid();
end $function$;

revoke all on function public.payment_suspend_billing(uuid,date,date,text), public.payment_resume_billing(uuid) from public, anon;
grant execute on function public.payment_suspend_billing(uuid,date,date,text), public.payment_resume_billing(uuid) to authenticated;

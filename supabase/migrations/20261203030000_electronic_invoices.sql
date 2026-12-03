-- Envio de faturas eletrónicas (recibos emitidos no FIZ e enviados pela app).
-- Alunos de treino: visto por aluno em student_module_permissions; dados fiscais já existem em student_profiles.
-- Alunos de Pilates: visto e dados fiscais em studio_group_members.
-- payment_invoices: registo de cada fatura enviada (número, destinatário, data). O PDF não fica guardado na app.

alter table public.student_module_permissions add column if not exists invoice_enabled boolean not null default false;

alter table public.studio_group_members
  add column if not exists invoice_enabled boolean not null default false,
  add column if not exists email text not null default '' check (char_length(email) <= 160),
  add column if not exists nif text not null default '' check (char_length(nif) <= 20),
  add column if not exists address text not null default '' check (char_length(address) <= 200),
  add column if not exists postal_code text not null default '' check (char_length(postal_code) <= 20),
  add column if not exists city text not null default '' check (char_length(city) <= 80);

create table if not exists public.payment_invoices (
  id uuid primary key default gen_random_uuid(),
  source text not null check (source in ('pt','pilates')),
  payment_id uuid not null,
  owner_id uuid not null references public.profiles(id),
  invoice_number text not null check (char_length(btrim(invoice_number)) between 1 and 60),
  sent_to text not null,
  sent_at timestamptz not null default now(),
  sent_by uuid references public.profiles(id),
  unique (source, payment_id)
);
alter table public.payment_invoices enable row level security;
drop policy if exists payment_invoices_read on public.payment_invoices;
create policy payment_invoices_read on public.payment_invoices for select to authenticated
  using ((source = 'pt' and owner_id = (select auth.uid())) or (source = 'pilates' and (select public.studio_can_access())));
grant select on public.payment_invoices to authenticated;

drop function if exists public.set_student_module_permissions(uuid, boolean, boolean);
create or replace function public.set_student_module_permissions(p_student uuid, p_agenda boolean, p_payments boolean, p_invoice boolean default null)
returns void language plpgsql security definer set search_path to '' as $$
begin
 if p_student is null or not public.payment_can_manage(p_student) then raise exception 'Sem permissão para gerir os acessos deste aluno.' using errcode='42501'; end if;
 if p_agenda is null or p_payments is null then raise exception 'Escolhe o acesso a cada secção.'; end if;
 insert into public.student_module_permissions(owner_id,student_id,agenda_enabled,payments_enabled,invoice_enabled)
 values(auth.uid(),p_student,p_agenda,p_payments,coalesce(p_invoice,false))
 on conflict(owner_id,student_id) do update set agenda_enabled=excluded.agenda_enabled,payments_enabled=excluded.payments_enabled,
   invoice_enabled=coalesce(p_invoice,public.student_module_permissions.invoice_enabled),updated_at=now();
end $$;
revoke all on function public.set_student_module_permissions(uuid,boolean,boolean,boolean) from public, anon;
grant execute on function public.set_student_module_permissions(uuid,boolean,boolean,boolean) to authenticated;

create or replace function public.get_student_module_permissions(p_student uuid)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare result jsonb;
begin
 if p_student is null or not public.payment_can_manage(p_student) then raise exception 'Sem permissão para gerir os acessos deste aluno.' using errcode='42501'; end if;
 select jsonb_build_object('agenda',agenda_enabled,'payments',payments_enabled,'invoice',invoice_enabled) into result
 from public.student_module_permissions where owner_id=auth.uid() and student_id=p_student;
 return coalesce(result,'{"agenda":true,"payments":true,"invoice":false}'::jsonb);
end $$;

-- Lista dos alunos de treino do professor com envio de fatura ativo.
create or replace function public.invoice_enabled_students()
returns setof uuid language sql stable security definer set search_path to '' as $$
 select student_id from public.student_module_permissions where owner_id = auth.uid() and invoice_enabled
$$;
revoke all on function public.invoice_enabled_students() from public, anon;
grant execute on function public.invoice_enabled_students() to authenticated;

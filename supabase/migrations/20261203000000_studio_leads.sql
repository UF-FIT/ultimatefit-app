-- Leads (manifestações de interesse) da Gestão do Estúdio.
-- Apenas a conta proprietária e os administradores ativos têm acesso
-- (public.studio_can_access); professores e alunos não veem nem alteram leads.

create table public.studio_leads (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references public.profiles(id),
 received_on date not null default ((now() at time zone 'Europe/Lisbon')::date),
 full_name text not null check (char_length(btrim(full_name)) between 1 and 120),
 source text not null default 'site' check (source in ('site','instagram','facebook','whatsapp','telefone','email','estudio','recomendacao','outro')),
 phone text not null default '' check (char_length(phone)<=60),
 email text not null default '' check (char_length(email)<=160),
 interest_pt boolean not null default false,
 interest_pilates boolean not null default false,
 interest_yoga boolean not null default false,
 interest_hiit boolean not null default false,
 status text not null default 'new' check (status in ('new','contacted','trial_scheduled','enrolled','follow_up','lost')),
 details text not null default '' check (char_length(details)<=4000),
 contact_log text not null default '' check (char_length(contact_log)<=4000),
 notes text not null default '' check (char_length(notes)<=4000),
 last_contact_on date,
 next_action_on date,
 external_ref text check (external_ref is null or char_length(external_ref)<=300),
 created_by uuid references public.profiles(id) default auth.uid(),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique (owner_id,external_ref)
);
create index studio_leads_owner_received on public.studio_leads(owner_id,received_on desc);
create index studio_leads_owner_status on public.studio_leads(owner_id,status);
create index studio_leads_created_by on public.studio_leads(created_by);

create trigger studio_leads_set_updated_at before update on public.studio_leads
 for each row execute function public.set_updated_at();

alter table public.studio_leads enable row level security;
revoke all on public.studio_leads from anon,authenticated;
grant select,insert,update,delete on public.studio_leads to authenticated;

create policy studio_leads_admins_all on public.studio_leads
 for all to authenticated
 using ((select public.studio_can_access()) and owner_id=(select public.studio_workspace_id()))
 with check ((select public.studio_can_access()) and owner_id=(select public.studio_workspace_id()));

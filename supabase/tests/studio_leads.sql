-- Verifica que só administradores/proprietário acedem às leads do estúdio.
-- Corre dentro de uma transação e termina com rollback.
begin;
set local role authenticated;
-- Rui Marques (admin): pode criar e ler.
select set_config('request.jwt.claim.sub','392fe540-ed9b-4548-9051-2f43405f11cc',true);
do $$
declare lid uuid; denied boolean;
begin
 insert into public.studio_leads(owner_id,full_name,source,external_ref)
 values (public.studio_workspace_id(),'Lead de teste','site','test:'||gen_random_uuid()) returning id into lid;
 if not exists(select 1 from public.studio_leads where id=lid) then raise exception 'Admin cannot read lead'; end if;
 perform set_config('test.lead_id',lid::text,true);
end $$;
-- Manuel Gonzalez (admin): vê a mesma lead.
select set_config('request.jwt.claim.sub','738c4451-20a3-4f92-95d9-cb48d63e079b',true);
do $$
begin
 if not exists(select 1 from public.studio_leads where id=current_setting('test.lead_id')::uuid) then raise exception 'Second admin cannot read lead'; end if;
end $$;
-- Diana Santos (professor): não vê nem altera.
select set_config('request.jwt.claim.sub','325d5fd5-c49a-4353-8a34-6eb61eb665cf',true);
do $$
declare denied boolean:=false; n integer;
begin
 if (select count(*) from public.studio_leads)<>0 then raise exception 'Trainer can read leads'; end if;
 update public.studio_leads set notes='x' where id=current_setting('test.lead_id')::uuid;
 get diagnostics n=row_count;
 if n<>0 then raise exception 'Trainer can update leads'; end if;
 begin
  insert into public.studio_leads(owner_id,full_name) values ('77ade089-d774-4dd0-8cad-0eb8e02f815c','x');
 exception when insufficient_privilege then denied:=true; end;
 if not denied then raise exception 'Trainer can insert leads'; end if;
end $$;
-- Utilizador desconhecido: nada.
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
do $$ begin if (select count(*) from public.studio_leads)<>0 then raise exception 'Outsider can read leads'; end if; end $$;
rollback;
